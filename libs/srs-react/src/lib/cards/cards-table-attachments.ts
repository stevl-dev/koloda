import { queriesAtom } from "@koloda/core-react";
import { getAttachmentKind, splitAttachmentMarks } from "@koloda/srs";
import type { Attachment, AttachmentKind } from "@koloda/srs";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { createContext, useMemo } from "react";

// WHY: a reference with no row, such as one sync has not brought in yet, keeps the image icon (MEDIA.md §Where Media
// Shows), so an empty map is a safe default.
export const AttachmentKindsContext = createContext<ReadonlyMap<Attachment["id"], AttachmentKind>>(new Map());

/** The kinds of the attachments the given cell texts mark, read in one batch. */
// INVARIANT: the table passes one page's content cells, so a page asks once, never once per cell.
export function useAttachmentKinds(texts: string[]): ReadonlyMap<Attachment["id"], AttachmentKind> {
  const { getAttachmentsQuery } = useAtomValue(queriesAtom);
  const key = Array.from(
    new Set(
      texts.flatMap((text) =>
        splitAttachmentMarks(text).flatMap((part) => (typeof part === "string" ? [] : [part.attachmentId])),
      ),
    ),
  )
    .sort()
    .join(",");
  const ids = useMemo(() => (key ? key.split(",") : []), [key]);
  // WHY: the last page's kinds stay while the next page's load, so its icons do not flash the image icon.
  const { data } = useQuery({
    ...getAttachmentsQuery(ids),
    enabled: ids.length > 0,
    placeholderData: keepPreviousData,
  });
  return useMemo(() => new Map((data ?? []).map((row) => [row.id, getAttachmentKind(row.mime)])), [data]);
}
