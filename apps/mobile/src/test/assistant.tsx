import type {
  AIModel,
  AIProfile,
  AIRuntime,
  AssistantToolEvent,
  ChatStreamChunk,
  ChatStreamRequest,
  SettingsChange,
} from "@koloda/ai";
import { resetAssistantEngineForTests, setAIProfileStateStorage } from "@koloda/assistant-react/engine";
import type { AIProfileStateStorage } from "@koloda/assistant-react/engine";
import { aiRuntimeAtom } from "@koloda/core-react";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import type { ReactNode } from "react";
import { Text } from "react-native";
import AssistantScreen from "../app/(tabs)/assistant/index";
import ConversationRoute from "../app/conversation/[id]/index";
import ConversationModelRoute from "../app/conversation/[id]/model";
import { AssistantHosts } from "../components/assistant-hosts";
import { queryProviders, returning } from "./cards";
import type { FakeFacadeOverrides } from "./fake-facade";

export const PROFILE = {
  id: "01900000-0000-7000-8000-000000000501",
  title: "Local",
  secrets: { provider: "openaiCompatible", baseUrl: "https://llm.example/v1" },
  hasSecrets: false,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
} as unknown as AIProfile;

// WHY: the façade takes timestamps as epoch milliseconds and returns ISO strings, which the host revives into Dates.
type Row = {
  id: string;
  title: string | null;
  state: unknown;
  createdAt: string;
  updatedAt?: string | null;
  // The list's summary, stored as the save gives it; a seeded row without it lists as a read draft.
  hasTurns?: boolean;
  isUnread?: boolean;
};
export type Chat = (
  onChunk: (chunk: ChatStreamChunk) => void,
  signal: AbortSignal,
  request: ChatStreamRequest,
  /** Reports a settings save to the runtime's subscribers, as the host's tool executor does. */
  reportSaved: (changes: SettingsChange[]) => void,
) => Promise<undefined>;

function idOf(args: string): string {
  return (JSON.parse(args) as { id: string }).id;
}

// The conversation table as the façade keeps it: what a save writes, a read returns.
export function conversationRows(rows = new Map<string, Row>()) {
  return {
    rows,
    getConversation: jest.fn((args: string) => Promise.resolve(JSON.stringify(rows.get(idOf(args)) ?? null))),
    // As the Rust repo lists them: the stored summary, never `state`.
    getConversations: jest.fn(() =>
      Promise.resolve(
        JSON.stringify(
          [...rows.values()].map(({ id, title, createdAt, updatedAt, hasTurns, isUnread }) => ({
            id,
            title,
            createdAt,
            updatedAt: updatedAt ?? null,
            hasTurns: hasTurns ?? false,
            isUnread: isUnread ?? false,
          })),
        ),
      ),
    ),
    setConversation: jest.fn((data: string) => {
      const { updatedAt, ...saved } = JSON.parse(data) as Omit<Row, "createdAt" | "updatedAt"> & {
        createdAt?: string;
        updatedAt?: number | null;
      };
      const row: Row = {
        createdAt: new Date().toISOString(),
        ...saved,
        updatedAt: updatedAt == null ? null : new Date(updatedAt).toISOString(),
      };
      rows.set(row.id, row);
      return Promise.resolve(JSON.stringify(row));
    }),
    deleteConversation: jest.fn((args: string) => {
      rows.delete(idOf(args));
      return Promise.resolve();
    }),
  };
}

export function replying(text: string): Chat {
  return async (onChunk) => {
    onChunk({ kind: "text", text });
    return undefined;
  };
}

// A run that reports each tool event and chunk in order, as the provider client would.
export function streaming(steps: Array<AssistantToolEvent | ChatStreamChunk>): Chat {
  return async (onChunk, _signal, request) => {
    for (const step of steps) {
      if (step.kind === "toolCall" || step.kind === "toolResult") request.onToolEvent?.(step);
      else onChunk(step);
    }
    return undefined;
  };
}

// A run that streams `text`, then holds until it is stopped.
export function holding(text: string): Chat {
  return (onChunk, signal) => {
    onChunk({ kind: "text", text });
    return new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(Object.assign(new Error("Aborted"), { name: "AbortError" })));
    });
  };
}

// The phone's preferences file, kept in memory.
export function memoryPreferences(): AIProfileStateStorage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  };
}

export type RenderOptions = {
  chats?: Chat[];
  profiles?: AIProfile[];
  models?: Record<string, AIModel[]>;
  preferences?: AIProfileStateStorage;
  conversations?: ReturnType<typeof conversationRows>;
  /** Further façade calls the screens read, such as the deck that proposed cards go to. */
  facade?: FakeFacadeOverrides;
  initialUrl?: string;
};

function DeckScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Text>{`Deck ${id} screen`}</Text>;
}

// WHY: the engine and its save queues outlive the rendered tree. Without this, after a suite's last test the screens
// unmount, a pending save retries on its backoff timer, logs after Jest has finished, and keeps the worker alive.
afterEach(() => resetAssistantEngineForTests());

export async function renderAssistant({
  chats = [],
  profiles = [PROFILE],
  conversations = conversationRows(),
  models = { [PROFILE.id]: [{ id: "model-1", name: "Model one" } as AIModel] },
  preferences = memoryPreferences(),
  facade = {},
  initialUrl = "/assistant",
}: RenderOptions = {}) {
  resetAssistantEngineForTests();
  setAIProfileStateStorage(preferences);
  const { client, store, Providers } = queryProviders({
    getAiProfiles: returning(profiles),
    getSettings: returning(null),
    getConversation: conversations.getConversation,
    getConversations: conversations.getConversations,
    setConversation: conversations.setConversation,
    deleteConversation: conversations.deleteConversation,
    ...facade,
  });
  const queue = [...chats];
  const settingsSavedListeners = new Set<(changes: SettingsChange[]) => void>();
  const reportSaved = (changes: SettingsChange[]) => {
    for (const listener of settingsSavedListeners) listener(changes);
  };
  const chat = jest.fn<ReturnType<AIRuntime["chat"]>, Parameters<AIRuntime["chat"]>>(
    (_profileId, request, onChunk, signal) => {
      const next = queue.shift();
      if (!next) throw new Error("no chat scripted");
      return next(onChunk, signal, request, reportSaved);
    },
  );
  store.set(aiRuntimeAtom, {
    listModels: async (profileId) => models[profileId] ?? [],
    chat,
    subscribeSettingsSaved: (listener) => {
      settingsSavedListeners.add(listener);
      return () => settingsSavedListeners.delete(listener);
    },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <Providers>
        <AssistantHosts>{children}</AssistantHosts>
      </Providers>
    );
  }
  const view = await renderRouter(
    {
      _layout: () => <Stack />,
      "assistant/index": AssistantScreen,
      "conversation/[id]/index": ConversationRoute,
      "conversation/[id]/model": ConversationModelRoute,
      "settings/ai": () => <Text>AI settings screen</Text>,
      "settings/learning": () => <Text>Learning settings screen</Text>,
      "deck/[id]/index": DeckScreen,
    },
    { initialUrl, wrapper: Wrapper },
  );
  return { chat, client, store, conversations, view };
}

// WHY: the prompt shows its text as styled children, not as `value`, so a mention can show in the link color.
export function promptText(): string {
  const collect = (node: ReturnType<typeof screen.getByLabelText> | string): string =>
    typeof node === "string" ? node : node.children.map(collect).join("");
  return collect(screen.getByLabelText("Message"));
}

export async function send(prompt: string) {
  await fireEvent.changeText(await screen.findByLabelText("Message"), prompt);
  await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).toBeEnabled());
  await fireEvent.press(screen.getByRole("button", { name: "Send" }));
}
