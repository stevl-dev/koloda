import { getAttachmentKind } from "@koloda/srs";
import { useQuery } from "@tanstack/react-query";
import { StyleSheet, View } from "react-native";
import { useMobileQueries } from "../host/queries-context";
import { CardImage } from "./card-image";
import { CardMedia } from "./card-media";

export type CardAttachmentProps = {
  id: string;
  alt: string;
  color: string;
};

/** A card's attachment reference: an image, or a player for audio and video, picked by the stored row's mime. */
export function CardAttachment({ id, alt, color }: CardAttachmentProps) {
  const { getAttachmentsQuery } = useMobileQueries();
  const { data: rows, isPending } = useQuery(getAttachmentsQuery([id]));
  const row = rows?.[0];
  // WHY: a reference with no row, or one whose row cannot be read, goes the image's way. It shows its alt text and
  // asks sync for the file, and once the row arrives (`host/sync-events.ts`) its kind picks the player.
  const kind = row ? getAttachmentKind(row.mime) : "image";

  // INVARIANT: the place stays empty while it loads, as an image's does (docs/specs/MEDIA.md §Where Media Shows).
  if (isPending) return <View testID="card-attachment-pending" style={styles.pending} />;
  if (kind === "image") return <CardImage id={id} alt={alt} color={color} />;
  return <CardMedia id={id} kind={kind} alt={alt} color={color} />;
}

const styles = StyleSheet.create({
  pending: { width: 1, height: 1 },
});
