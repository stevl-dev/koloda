import { cardMediaUrlAtom, fetchedAttachmentsAtom, queriesAtom } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import { markdownToHtml } from "@koloda/srs/markdown-html";
import type { AttachmentContent, CardMediaMime } from "@koloda/srs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAttachmentImages } from "./use-attachment-images";

type MarkdownProps = { html: string };

function Markdown({ html }: MarkdownProps) {
  const ref = useRef<HTMLDivElement>(null);
  useAttachmentImages(ref, html);
  return <div ref={ref} dangerouslySetInnerHTML={{ __html: html }} />;
}

const MISSING_ID = "0".repeat(64);
const OTHER_ID = "1".repeat(64);

function content(id: string, mime: CardMediaMime = "image/png"): AttachmentContent {
  return {
    id,
    mime,
    size: 1,
    width: 10,
    height: 20,
    createdAt: new Date(0),
    bytes: new Uint8Array([1]),
  };
}

type FieldOptions = { isDesktop?: boolean; markdown?: string };

function renderField(stored: Map<string, AttachmentContent>, { isDesktop = false, markdown }: FieldOptions = {}) {
  const store = createStore();
  // WHY: the desktop app serves files by URL and sets no bytes query, as `apps/electron-react` does.
  const bytesQuery = isDesktop
    ? {}
    : {
        getAttachmentQuery: (id: string) => ({
          queryKey: ["attachments", id],
          queryFn: async () => stored.get(id) ?? null,
        }),
      };
  store.set(queriesAtom, {
    ...bytesQuery,
    getAttachmentsQuery: (ids: string[]) => ({
      queryKey: ["attachments", "rows", ...ids],
      queryFn: async () => ids.flatMap((id) => stored.get(id) ?? []),
    }),
  } as unknown as Queries);
  if (isDesktop) store.set(cardMediaUrlAtom, () => (id: string) => `koloda-media://${id}`);
  const html = markdownToHtml(markdown ?? `![missing](attachment:${MISSING_ID})`, { shouldKeepAttachmentImages: true });

  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <JotaiProvider store={store}>
        <Markdown html={html} />
      </JotaiProvider>
    </QueryClientProvider>,
  );
  return { ...view, store };
}

describe("useAttachmentImages", () => {
  beforeEach(() => {
    // WHY: jsdom implements neither object URL function.
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:test"), revokeObjectURL: vi.fn() });
  });

  afterEach(() => {
    Reflect.deleteProperty(URL, "createObjectURL");
    Reflect.deleteProperty(URL, "revokeObjectURL");
  });

  it("shows a missing attachment as its alt text, not an image without a source", async () => {
    const { container } = renderField(new Map());

    await waitFor(() => expect(container.querySelector("img")).toBeNull());
    expect(container.textContent).toBe("missing\n");
  });

  it("shows a missing attachment once sync downloads it", async () => {
    const stored = new Map<string, AttachmentContent>();
    const { container, store } = renderField(stored);
    await waitFor(() => expect(container.textContent).toBe("missing\n"));

    stored.set(MISSING_ID, content(MISSING_ID));
    act(() => store.set(fetchedAttachmentsAtom, [MISSING_ID]));

    await waitFor(() => expect(container.querySelector("img")?.getAttribute("src")).toBe("blob:test"));
    expect(container.textContent).toBe("\n");
  });

  it("shows a stored attachment whose bytes cannot be read as its alt text", async () => {
    const { container } = renderField(new Map([[MISSING_ID, content(MISSING_ID)]]));
    const img = await waitFor(() => {
      const loaded = container.querySelector("img");
      expect(loaded?.getAttribute("src")).toBe("blob:test");
      return loaded as HTMLImageElement;
    });

    act(() => {
      img.dispatchEvent(new Event("error"));
    });

    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toBe("missing\n");
  });

  it("shows an image from the desktop's scheme at its stored size, without loading its bytes", async () => {
    const { container } = renderField(new Map([[OTHER_ID, content(OTHER_ID)]]), {
      isDesktop: true,
      markdown: `![a cat](attachment:${OTHER_ID})`,
    });

    const img = await waitFor(() => {
      const shown = container.querySelector("img");
      expect(shown?.getAttribute("src")).toBe(`koloda-media://${OTHER_ID}`);
      return shown as HTMLImageElement;
    });
    expect([img.width, img.height, img.classList.contains("invisible")]).toEqual([10, 20, false]);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("keeps the alt text when sync downloads other images", async () => {
    const stored = new Map<string, AttachmentContent>();
    const { container, store } = renderField(stored);
    await waitFor(() => expect(container.textContent).toBe("missing\n"));

    stored.set(MISSING_ID, content(MISSING_ID));
    act(() => store.set(fetchedAttachmentsAtom, [OTHER_ID]));

    // WHY: a matched batch puts the `<img>` back at once, before it loads.
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toBe("missing\n");
  });
});

describe("useAttachmentImages with audio and video", () => {
  const AUDIO_ID = "2".repeat(64);
  const VIDEO_ID = "3".repeat(64);
  const markdown = `![voice](attachment:${AUDIO_ID})\n\n![](attachment:${VIDEO_ID})`;
  const findPlayer = <T extends Element>(container: HTMLElement, selector: string) =>
    waitFor(() => {
      const player = container.querySelector<T>(selector);
      expect(player).not.toBeNull();
      return player as T;
    });
  const stored = () =>
    new Map([
      [AUDIO_ID, content(AUDIO_ID, "audio/ogg")],
      [VIDEO_ID, content(VIDEO_ID, "video/webm")],
    ]);

  it("makes a player per kind from the desktop's scheme, labeled with the alt text, that does not play on its own", async () => {
    const { container } = renderField(stored(), { isDesktop: true, markdown });

    const audio = await findPlayer<HTMLAudioElement>(container, "audio");
    const video = await findPlayer<HTMLVideoElement>(container, "video");
    expect([audio.src, audio.getAttribute("aria-label"), audio.controls, audio.preload, audio.autoplay]).toEqual([
      `koloda-media://${AUDIO_ID}`,
      "voice",
      true,
      "metadata",
      false,
    ]);
    expect([video.src, video.hasAttribute("aria-label"), video.controls]).toEqual([
      `koloda-media://${VIDEO_ID}`,
      false,
      true,
    ]);
    expect(container.querySelector("img")).toBeNull();
  });

  it("shows the alt text when the player cannot play the file", async () => {
    const { container } = renderField(stored(), { isDesktop: true, markdown });
    const audio = await findPlayer<HTMLAudioElement>(container, "audio");

    act(() => {
      audio.dispatchEvent(new Event("error"));
    });

    expect(container.querySelector("audio")).toBeNull();
    expect(container.textContent).toContain("voice");
  });

  it("shows audio and video as their alt text where the host serves no files", async () => {
    const { container } = renderField(stored(), { markdown });

    await waitFor(() => expect(container.querySelector("img")).toBeNull());
    expect(container.querySelector("audio, video")).toBeNull();
    expect(container.textContent).toContain("voice");
  });

  it("makes the player once sync downloads the file", async () => {
    const rows = new Map<string, AttachmentContent>();
    const { container, store } = renderField(rows, { isDesktop: true, markdown });
    await waitFor(() => expect(container.textContent).toContain("voice"));
    expect(container.querySelector("audio")).toBeNull();

    rows.set(AUDIO_ID, content(AUDIO_ID, "audio/ogg"));
    act(() => store.set(fetchedAttachmentsAtom, [AUDIO_ID]));

    await waitFor(() =>
      expect(container.querySelector("audio")?.getAttribute("src")).toBe(`koloda-media://${AUDIO_ID}`),
    );
    expect(container.querySelector("video")).toBeNull();
  });
});
