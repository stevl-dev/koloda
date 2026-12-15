import { cardMediaUrlAtom, fetchedAttachmentsAtom, queriesAtom } from "@koloda/core-react";
import { getAttachmentKind } from "@koloda/srs";
import type { Attachment, AttachmentKind } from "@koloda/srs";
import type { QueryClient } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useStore } from "jotai";
import { useEffect } from "react";
import type { RefObject } from "react";
import { createAttachmentImageCache } from "./attachment-image-cache";
import type { AttachmentImageCache, AttachmentImageLease } from "./attachment-image-cache";

const RELEASED_IMAGES_LIMIT = 8;

const caches = new WeakMap<QueryClient, AttachmentImageCache>();

// INVARIANT: only a host with no media URL (the web demo) loads image bytes; a host that serves files has no cache.
function useAttachmentImageCache() {
  const queryClient = useQueryClient();
  const { getAttachmentQuery } = useAtomValue(queriesAtom);
  if (!getAttachmentQuery) return null;
  let cache = caches.get(queryClient);
  if (!cache) {
    // WHY: gcTime 0 drops the bytes from the query cache once fetched; the Blob is the only copy.
    cache = createAttachmentImageCache(
      (id) => queryClient.fetchQuery({ ...getAttachmentQuery(id), gcTime: 0 }),
      RELEASED_IMAGES_LIMIT,
    );
    caches.set(queryClient, cache);
  }
  return cache;
}

const idOf = (img: HTMLImageElement) => img.dataset.attachmentId ?? "";

export function useAttachmentImages(containerRef: RefObject<HTMLElement | null>, html: string) {
  const cache = useAttachmentImageCache();
  const queryClient = useQueryClient();
  const { getAttachmentsQuery } = useAtomValue(queriesAtom);
  const mediaUrl = useAtomValue(cardMediaUrlAtom);
  const store = useStore();

  useEffect(() => {
    const refs = Array.from(containerRef.current?.querySelectorAll<HTMLImageElement>("img[data-attachment-id]") ?? []);
    if (refs.length === 0) return;
    let isCurrent = true;
    const leases: AttachmentImageLease[] = [];
    const missing = new Map<HTMLImageElement, Text>();

    const showAltText = (img: HTMLImageElement) => {
      const altText = document.createTextNode(img.alt);
      img.replaceWith(altText);
      missing.set(img, altText);
    };

    const showImage = (img: HTMLImageElement, row: Attachment) => {
      img.addEventListener("error", () => img.replaceWith(img.alt), { once: true });
      if (mediaUrl) {
        img.src = mediaUrl(row.id);
        if (row.width) img.width = row.width;
        if (row.height) img.height = row.height;
        img.classList.remove("invisible");
        return;
      }
      if (!cache) {
        showAltText(img);
        return;
      }
      const lease = cache.acquire(row.id);
      leases.push(lease);
      void lease.image.then((image) => {
        if (!isCurrent) return;
        if (!image) {
          showAltText(img);
          return;
        }
        img.src = image.url;
        if (image.width) img.width = image.width;
        if (image.height) img.height = image.height;
        img.classList.remove("invisible");
      });
    };

    // INVARIANT: the players are made here, never from card text: `markdownToHtml` emits only
    // `<img data-attachment-id>`, so no field can place a media element of its own.
    const showPlayer = (img: HTMLImageElement, kind: Exclude<AttachmentKind, "image">, url: string) => {
      const player = document.createElement(kind);
      player.controls = true;
      player.preload = "metadata";
      player.className = "block max-w-full";
      if (img.alt) player.setAttribute("aria-label", img.alt);
      // WHY: a format the desktop cannot decode, or a file gone from disk, fails here; the alt text shows instead.
      player.addEventListener("error", () => player.replaceWith(img.alt), { once: true });
      player.src = url;
      img.replaceWith(player);
    };

    const show = async (imgs: HTMLImageElement[]) => {
      // WHY: browsers draw a broken-image icon for an image without a source or with unreadable bytes.
      // Its place stays empty while it loads; a missing or unreadable attachment becomes its alt text.
      for (const img of imgs) img.classList.add("invisible");
      const ids = [...new Set(imgs.map(idOf))];
      const rows = await queryClient
        .fetchQuery({ ...getAttachmentsQuery(ids), gcTime: 0 })
        .catch((): Attachment[] => []);
      if (!isCurrent) return;
      const byId = new Map(rows.map((row) => [row.id, row]));
      for (const img of imgs) {
        const row = byId.get(idOf(img));
        const kind = row && getAttachmentKind(row.mime);
        if (!row || !kind) showAltText(img);
        else if (kind === "image") showImage(img, row);
        else if (mediaUrl) showPlayer(img, kind, mediaUrl(row.id));
        else showAltText(img);
      }
    };

    void show(refs);

    // WHY: sync may download a missing attachment while it is shown (`SYNC.md` §Status). The field's HTML does not
    // change, so this effect does not re-run; the `<img>` it replaced comes back and shows again.
    const unsubscribe = store.sub(fetchedAttachmentsAtom, () => {
      const ids = store.get(fetchedAttachmentsAtom);
      const arrived = Array.from(missing).filter(([img]) => ids.includes(idOf(img)));
      for (const [img, altText] of arrived) {
        missing.delete(img);
        altText.replaceWith(img);
      }
      if (arrived.length > 0) void show(arrived.map(([img]) => img));
    });

    return () => {
      isCurrent = false;
      unsubscribe();
      for (const lease of leases) lease.release();
    };
  }, [cache, containerRef, getAttachmentsQuery, html, mediaUrl, queryClient, store]);
}
