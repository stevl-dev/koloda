import type { AttachmentKind } from "@koloda/srs";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useVideoPlayer, VideoView } from "expo-video";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useMobileQueries } from "../host/queries-context";

type Size = { width: number; height: number };

const VIDEO_ASPECT_RATIO = 16 / 9;

export type CardMediaProps = {
  id: string;
  kind: Exclude<AttachmentKind, "image">;
  alt: string;
  color: string;
};

// INVARIANT: nothing plays until the user presses play (docs/specs/MEDIA.md §Where Media Shows); neither player is
// told to play when it loads.
export function CardMedia({ id, kind, alt, color }: CardMediaProps) {
  const { getAttachmentFileQuery, requestImage } = useMobileQueries();
  const { data: path, isPending, isError } = useQuery(getAttachmentFileQuery(id));
  const isMissing = path === null;
  // WHY: the engine's `attachmentsFetched` event refreshes the path once the file arrives (`host/sync-events.ts`).
  useEffect(() => {
    if (isMissing) requestImage(id);
  }, [isMissing, id, requestImage]);
  const [isBroken, setIsBroken] = useState(false);
  const markBroken = useCallback(() => setIsBroken(true), []);

  if (isPending) return <View testID="card-media-pending" style={styles.pending} />;
  // WHY: a missing file, or one the phone cannot play, such as a codec it cannot decode, shows its alt text.
  if (isError || !path || isBroken) return <Text style={{ color }}>{alt}</Text>;

  const uri = `file://${path}`;
  return kind === "audio" ? (
    <CardAudio uri={uri} alt={alt} color={color} onError={markBroken} />
  ) : (
    <CardVideo uri={uri} alt={alt} onError={markBroken} />
  );
}

type PlayerProps = { uri: string; alt: string; onError: () => void };

function CardAudio({ uri, alt, color, onError }: PlayerProps & { color: string }) {
  const { _ } = useLingui();
  const player = useAudioPlayer({ uri });
  const status = useAudioPlayerStatus(player);
  const hasError = status.error !== null;
  useEffect(() => {
    if (hasError) onError();
  }, [hasError, onError]);

  const toggle = () => {
    if (status.playing) {
      player.pause();
      return;
    }
    // WHY: a finished player stays at its end, where play does nothing; the next press starts it over.
    if (status.duration > 0 && status.currentTime >= status.duration) {
      void player.seekTo(0).then(() => player.play());
      return;
    }
    player.play();
  };

  return (
    <View style={styles.audio}>
      <Pressable
        testID="card-audio"
        accessibilityRole="button"
        accessibilityLabel={_(status.playing ? msg`mobile.card.media.pause` : msg`mobile.card.media.play`)}
        accessibilityHint={alt || undefined}
        onPress={toggle}
        hitSlop={8}
        style={[styles.audioButton, { borderColor: color }]}
      >
        <Text style={[styles.audioGlyph, { color }]}>{status.playing ? "❚❚" : "▶︎"}</Text>
      </Pressable>
      <Text style={[styles.audioText, { color }]} numberOfLines={1}>
        {alt ? `${alt} · ` : ""}
        {formatPosition(status.currentTime)} / {formatPosition(status.duration)}
      </Text>
    </View>
  );
}

function CardVideo({ uri, alt, onError }: PlayerProps) {
  const player = useVideoPlayer({ uri });
  const [size, setSize] = useState<Size | null>(null);
  useEffect(() => {
    const status = player.addListener("statusChange", ({ status: next }) => {
      if (next === "error") onError();
    });
    const load = player.addListener("sourceLoad", ({ availableVideoTracks }) => {
      const track = availableVideoTracks[0]?.size;
      if (track && track.width > 0 && track.height > 0) setSize(track);
    });
    return () => {
      status.remove();
      load.remove();
    };
  }, [player, onError]);

  return (
    <VideoView
      testID="card-video"
      player={player}
      nativeControls
      contentFit="contain"
      accessibilityLabel={alt || undefined}
      style={[styles.video, { aspectRatio: size ? size.width / size.height : VIDEO_ASPECT_RATIO }]}
    />
  );
}

// WHY: a position reads as minutes and seconds, as a phone's own player shows it; an unknown duration reads 0:00.
function formatPosition(seconds: number) {
  const whole = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

const styles = StyleSheet.create({
  pending: { width: 1, height: 1 },
  audio: { flexDirection: "row", alignItems: "center", gap: 10 },
  audioButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  audioGlyph: { fontSize: 14 },
  audioText: { flexShrink: 1, fontSize: 14, fontVariant: ["tabular-nums"] },
  video: { width: "100%" },
});
