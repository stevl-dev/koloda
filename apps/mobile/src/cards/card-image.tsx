import { useQuery } from "@tanstack/react-query";
import { Image, useImage } from "expo-image";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useMobileQueries } from "../host/queries-context";

export type CardImageProps = {
  id: string;
  alt: string;
  color: string;
};

export function CardImage({ id, alt, color }: CardImageProps) {
  const { getAttachmentFileQuery, requestImage } = useMobileQueries();
  const { data: path, isPending, isError } = useQuery(getAttachmentFileQuery(id));
  const isMissing = path === null;
  // WHY: the engine's `attachmentsFetched` event refreshes the path once the bytes arrive (`host/sync-events.ts`).
  useEffect(() => {
    if (isMissing) requestImage(id);
  }, [isMissing, id, requestImage]);

  if (isPending) return <PendingImage />;
  if (isError || !path) return <Text style={{ color }}>{alt}</Text>;
  // WHY: keyed by path, so a new file starts a new decode instead of showing the previous image until it ends.
  return <DecodedCardImage key={path} uri={`file://${path}`} alt={alt} color={color} />;
}

type DecodedCardImageProps = {
  uri: string;
  alt: string;
  color: string;
};

function DecodedCardImage({ uri, alt, color }: DecodedCardImageProps) {
  const [isBroken, setIsBroken] = useState(false);
  // INVARIANT: decode with `useImage` and no size option. On Android only that path keeps an image at full size
  // and still caps its bitmap at the platform's drawable limit (at least 100 MB); a large photo past it crashes.
  // The `Image` component offers no such path: with downscaling on, it decodes for its first, tiny layout,
  // and `onLoad` reports that small size; with downscaling off, it decodes with no cap.
  const image = useImage(uri, { onError: () => setIsBroken(true) });

  if (isBroken) return <Text style={{ color }}>{alt}</Text>;
  if (!image) return <PendingImage />;
  return (
    <Image
      testID="card-image"
      source={image}
      accessibilityLabel={alt}
      contentFit="contain"
      style={{ width: image.width, maxWidth: "100%", aspectRatio: image.width / image.height }}
    />
  );
}

// INVARIANT: the image's place stays empty while it loads (docs/specs/MEDIA.md §Where Media Shows).
function PendingImage() {
  return <View testID="card-image-pending" style={styles.pending} />;
}

const styles = StyleSheet.create({
  pending: { width: 1, height: 1 },
});
