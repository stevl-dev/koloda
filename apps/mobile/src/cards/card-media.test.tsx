import type { CardMediaMime } from "@koloda/srs";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type * as ExpoAudio from "expo-audio";
import type * as ExpoVideo from "expo-video";
import type * as React from "react";
import type * as ReactNative from "react-native";
import { createMobileQueries } from "../host/queries";
import { MobileQueriesContext } from "../host/queries-context";
import { activateLanguage } from "../i18n";
import { fakeFacade } from "../test/fake-facade";
import type { FakeFacadeOverrides } from "../test/fake-facade";
import { CardMarkdown } from "./card-markdown";

type Listener = (payload: unknown) => void;

const mockAudioPlayer = { play: jest.fn(), pause: jest.fn(), seekTo: jest.fn(() => Promise.resolve()) };
const mockAudioStatus = { playing: false, currentTime: 0, duration: 65, error: null as string | null };
const mockVideoListeners = new Map<string, Listener>();
const mockVideoPlayer = {
  play: jest.fn(),
  addListener: jest.fn((event: string, listener: Listener) => {
    mockVideoListeners.set(event, listener);
    return { remove: () => mockVideoListeners.delete(event) };
  }),
};

jest.mock("expo-audio", () => ({
  useAudioPlayer: jest.fn(() => mockAudioPlayer),
  useAudioPlayerStatus: jest.fn(() => mockAudioStatus),
}));

jest.mock("expo-video", () => {
  const { createElement } = jest.requireActual<typeof React>("react");
  const { View } = jest.requireActual<typeof ReactNative>("react-native");
  return {
    useVideoPlayer: jest.fn(() => mockVideoPlayer),
    VideoView: (props: object) => createElement(View, props),
  };
});

const { useAudioPlayer } = jest.requireMock<typeof ExpoAudio>("expo-audio");
const { useVideoPlayer } = jest.requireMock<typeof ExpoVideo>("expo-video");

const AUDIO_ID = "a".repeat(64);
const VIDEO_ID = "b".repeat(64);
const MIMES: Record<string, CardMediaMime> = { [AUDIO_ID]: "audio/ogg", [VIDEO_ID]: "video/mp4" };

function row(id: string) {
  return { id, mime: MIMES[id], size: 1, width: null, height: null, createdAt: "2026-11-01T00:00:00.000Z" };
}

// The stored file's path of an attachment, or undefined when the database lacks it.
type FilePath = (id: string) => Promise<string | undefined>;

async function renderCard(
  text: string,
  filePath: FilePath = (id) => Promise.resolve(`/files/${id}`),
  overrides: FakeFacadeOverrides = {},
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const getAttachmentFile = async (args: string) => {
    const { id } = JSON.parse(args) as { id: string };
    const path = await filePath(id);
    return JSON.stringify(path === undefined ? null : { path, mime: MIMES[id] });
  };
  const getAttachments = async (args: string) => {
    const { ids } = JSON.parse(args) as { ids: string[] };
    return JSON.stringify(ids.filter((id) => id in MIMES).map(row));
  };
  activateLanguage("en");
  await render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <MobileQueriesContext.Provider
          value={createMobileQueries(fakeFacade({ getAttachmentFile, getAttachments, ...overrides }))}
        >
          <CardMarkdown text={text} />
        </MobileQueriesContext.Provider>
      </QueryClientProvider>
    </I18nProvider>,
  );
  return client;
}

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(mockAudioStatus, { playing: false, currentTime: 0, duration: 65, error: null });
  mockVideoListeners.clear();
});

describe("CardMarkdown audio and video", () => {
  it("plays a card's audio from its stored file only when its button is pressed, and shows its position", async () => {
    await renderCard(`*Listen: ![voice](attachment:${AUDIO_ID}) now*`);

    const button = await screen.findByRole("button", { name: "Play" });
    expect(useAudioPlayer).toHaveBeenCalledWith({ uri: `file:///files/${AUDIO_ID}` });
    expect(screen.getByText("voice · 0:00 / 1:05")).toBeTruthy();
    expect(screen.getByText("Listen:")).toBeTruthy();
    expect(mockAudioPlayer.play).not.toHaveBeenCalled();

    fireEvent.press(button);

    expect(mockAudioPlayer.play).toHaveBeenCalledTimes(1);
  });

  it("starts a finished audio over on the next press", async () => {
    Object.assign(mockAudioStatus, { currentTime: 65 });
    await renderCard(`![voice](attachment:${AUDIO_ID})`);

    await act(async () => {
      fireEvent.press(await screen.findByRole("button", { name: "Play" }));
    });

    expect(mockAudioPlayer.seekTo).toHaveBeenCalledWith(0);
    expect(mockAudioPlayer.play).toHaveBeenCalledTimes(1);
  });

  it("shows a card's video with native controls, sized to the video once it loads, without playing it", async () => {
    await renderCard(`![clip](attachment:${VIDEO_ID})`);

    const video = await screen.findByTestId("card-video");
    expect(useVideoPlayer).toHaveBeenCalledWith({ uri: `file:///files/${VIDEO_ID}` });
    expect(video.props.nativeControls).toBe(true);
    expect(video.props.accessibilityLabel).toBe("clip");

    await act(async () =>
      mockVideoListeners.get("sourceLoad")?.({ availableVideoTracks: [{ size: { width: 720, height: 1280 } }] }),
    );

    expect(screen.getByTestId("card-video").props.style).toContainEqual({ aspectRatio: 720 / 1280 });
    expect(mockVideoPlayer.play).not.toHaveBeenCalled();
  });

  it("shows the alt text when the player cannot play the file", async () => {
    await renderCard(`![clip](attachment:${VIDEO_ID})`);
    await screen.findByTestId("card-video");

    await act(async () => mockVideoListeners.get("statusChange")?.({ status: "error" }));

    expect(screen.queryByTestId("card-video")).toBeNull();
    expect(screen.getByText("clip")).toBeTruthy();
  });

  it("shows the alt text of audio whose player reports an error", async () => {
    Object.assign(mockAudioStatus, { error: "unsupported" });
    await renderCard(`![voice](attachment:${AUDIO_ID})`);

    expect(await screen.findByText("voice")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows the alt text of audio whose file is missing, and asks sync for it", async () => {
    const syncRequestImages = jest.fn();
    await renderCard(`![voice](attachment:${AUDIO_ID})`, () => Promise.resolve(undefined), { syncRequestImages });

    expect(await screen.findByText("voice")).toBeTruthy();
    expect(syncRequestImages).toHaveBeenCalledWith([AUDIO_ID]);
    expect(useAudioPlayer).not.toHaveBeenCalled();
  });

  it("makes the player once sync brings in a reference that had no row", async () => {
    const unknownId = "c".repeat(64);
    let path: string | undefined;
    const client = await renderCard(`![song](attachment:${unknownId})`, () => Promise.resolve(path));
    expect(await screen.findByText("song")).toBeTruthy();

    MIMES[unknownId] = "audio/mpeg";
    path = `/files/${unknownId}`;
    await act(() => client.invalidateQueries());

    expect(await screen.findByRole("button", { name: "Play" })).toBeTruthy();
    delete MIMES[unknownId];
  });
});
