import type { AIModel } from "@koloda/ai";
import type { AttachableFile, ConversationFileKind } from "@koloda/assistant-react/engine";
import { AppError } from "@koloda/app";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { pickConversationFiles } from "../host/conversation-files";
import { conversationRows, PROFILE, promptText, renderAssistant, replying, send } from "../test/assistant";
import type { Chat } from "../test/assistant";

jest.mock("../host/conversation-files", () => ({ pickConversationFiles: jest.fn() }));

// WHY: a stored file's id is its content hash, which the conversation file URL requires (`@koloda/ai`).
function fileId(n: number) {
  return String(n).padStart(64, "a");
}

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const READER = { id: "reader", name: "Reader", has_image_input: true, has_pdf_input: true } as AIModel;
const PLAIN = { id: "plain", name: "Plain", has_image_input: false, has_pdf_input: false } as AIModel;

function file(name: string, kind: ConversationFileKind | null, bytes: number[], isUntyped = false): AttachableFile {
  return { name, isUntyped, getKind: async () => kind, read: async () => ({ bytes: new Uint8Array(bytes) }) };
}

const IMAGE = file("scan.png", "image", PNG);
const PDF = file("chapter.pdf", "pdf", [0x25, 0x50, 0x44, 0x46]);
const TEXT = file("notes.txt", "text", [0x68, 0x69]);

// The façade's conversation files: what an add stores, a read returns.
function storedFiles() {
  const files = new Map<string, { bytes: string; mime: string }>();
  const mimeOf = (base64: string) => {
    if (base64.startsWith("iVBOR")) return "image/png";
    return base64.startsWith("JVBERg") ? "application/pdf" : "text/plain";
  };
  return {
    files,
    addConversationAttachment: jest.fn(async (args: string) => {
      const { bytes } = JSON.parse(args) as { bytes: string };
      const id = fileId(files.size + 1);
      files.set(id, { bytes, mime: mimeOf(bytes) });
      return JSON.stringify({ id, mime: mimeOf(bytes), size: 1, width: null, height: null, createdAt: Date.now() });
    }),
    getConversationAttachment: jest.fn(async (args: string) => {
      const id = (JSON.parse(args) as { id: string }).id;
      const stored = files.get(id);
      return JSON.stringify(
        stored ? { id, ...stored, size: 1, width: null, height: null, createdAt: Date.now() } : null,
      );
    }),
  };
}

async function renderWith(model: AIModel, chats = [replying("Got it")]) {
  const stored = storedFiles();
  const view = await renderAssistant({
    chats,
    models: { [PROFILE.id]: [model] },
    facade: {
      addConversationAttachment: stored.addConversationAttachment,
      getConversationAttachment: stored.getConversationAttachment,
    },
    initialUrl: "/conversation/new",
  });
  return { ...view, stored };
}

async function attach(...files: AttachableFile[]) {
  jest.mocked(pickConversationFiles).mockResolvedValueOnce(files);
  await fireEvent.press(await screen.findByRole("button", { name: "Attach" }));
}

describe("attaching files in the phone's assistant", () => {
  it("hides Attach while no model is selected", async () => {
    await renderAssistant({ models: { [PROFILE.id]: [] }, initialUrl: "/conversation/new" });

    await screen.findByLabelText("Message");
    expect(screen.queryByRole("button", { name: "Attach" })).toBeNull();
  });

  it("attaches an image, a PDF, and a text file, sends them with the prompt, and shows them on the message", async () => {
    const { chat } = await renderWith(READER);

    await attach(IMAGE, PDF, TEXT);

    expect(await screen.findByTestId("conversation-image")).toBeTruthy();
    expect(screen.getByText("chapter.pdf")).toBeTruthy();
    expect(screen.getByText("notes.txt")).toBeTruthy();
    await send("Look");

    expect(await screen.findByText("Got it")).toBeTruthy();
    expect(screen.queryAllByRole("button", { name: "Remove file" })).toHaveLength(0);
    expect(screen.getByText("chapter.pdf")).toBeTruthy();
    expect(chat.mock.calls[0][1].messages.at(-1)?.content).toEqual([
      { type: "file", attachmentId: fileId(1) },
      { type: "file", attachmentId: fileId(2), filename: "chapter.pdf" },
      { type: "file", attachmentId: fileId(3), filename: "notes.txt" },
      { type: "text", text: "Look" },
    ]);
  });

  it("sends a prompt of files alone", async () => {
    await renderWith(READER);

    await attach(TEXT);
    await screen.findByText("notes.txt");

    expect(screen.getByRole("button", { name: "Send" })).toBeEnabled();
  });

  it("refuses a kind the model does not take with the reason, and still attaches the others", async () => {
    await renderWith(PLAIN);

    await attach(IMAGE, TEXT);

    expect(await screen.findByText("notes.txt")).toBeTruthy();
    expect(screen.getByText(/this model does not accept images/i)).toBeTruthy();
    expect(screen.queryByTestId("conversation-image")).toBeNull();
  });

  it("says why a file failed: too large, or of no accepted kind; an untyped file of no kind is skipped", async () => {
    const tooLarge: AttachableFile = {
      ...PDF,
      read: () => Promise.reject(new AppError("validation.conversation-attachments.pdf-too-large")),
    };
    await renderWith(READER);

    await attach(tooLarge, file("report.docx", null, []), file("scan", null, [], true), TEXT);

    expect(await screen.findByText("PDF can't be larger than 20 MB")).toBeTruthy();
    expect(
      screen.getAllByText("Only PNG, JPEG, GIF, and WebP images, PDF files, and UTF-8 text files are supported"),
    ).toHaveLength(1);
    expect(screen.getByText("notes.txt")).toBeTruthy();
  });

  it("attaches an image to a model of unknown input once its Accepts images switch is on", async () => {
    await renderAssistant({
      profiles: [{ ...PROFILE, imageInputModelIds: ["unknown"] }],
      models: { [PROFILE.id]: [{ id: "unknown", name: "Unknown" } as AIModel] },
      facade: storedFiles(),
      initialUrl: "/conversation/new",
    });

    await attach(IMAGE);

    expect(await screen.findByTestId("conversation-image")).toBeTruthy();
  });

  it("removes an attached file from the prompt", async () => {
    await renderWith(READER);
    await attach(TEXT);
    await screen.findByText("notes.txt");

    await fireEvent.press(screen.getByRole("button", { name: "Remove file" }));

    expect(screen.queryByText("notes.txt")).toBeNull();
  });

  it("puts a reverted prompt's files back in the prompt", async () => {
    await renderWith(READER);
    await attach(TEXT);
    await screen.findByText("notes.txt");
    await send("Read this");
    await screen.findByText("Got it");

    await fireEvent.press(screen.getByRole("button", { name: "Revert" }));

    expect(promptText()).toBe("Read this");
    expect(screen.getByRole("button", { name: "Remove file" })).toBeTruthy();
  });

  it("blocks Send while the conversation holds images the model does not take", async () => {
    const conversations = conversationRows(
      new Map([
        [
          "c1",
          {
            id: "c1",
            title: "Pictures",
            createdAt: "2026-01-01T00:00:00.000Z",
            state: {
              schemaVersion: 1,
              id: "c1",
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: null,
              runs: {},
              activeRunId: null,
              dismissedRunErrorId: null,
              profileId: null,
              modelId: null,
              modelParameters: {},
              lastReadRunId: null,
              promptInput: "",
              messages: [
                {
                  id: "m1",
                  role: "user",
                  parts: [
                    { type: "file", url: `conversation-attachment:${fileId(1)}`, mediaType: "image/png" },
                    { type: "text", text: "Look" },
                  ],
                },
              ],
            },
          },
        ],
      ]),
    );
    await renderAssistant({
      conversations,
      models: { [PROFILE.id]: [PLAIN] },
      facade: storedFiles(),
      initialUrl: "/conversation/c1",
    });

    await screen.findByText("Look");
    await act(() => fireEvent.changeText(screen.getByLabelText("Message"), "And this?"));

    expect(screen.getByText(/the selected model does not accept them/)).toBeTruthy();
    await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).toBeDisabled());
  });

  it("offers Retry only while the model takes the conversation's files", async () => {
    const failing: Chat = () => Promise.reject(new Error("boom"));
    await renderAssistant({
      chats: [failing],
      models: { [PROFILE.id]: [READER, PLAIN] },
      facade: storedFiles(),
      initialUrl: "/conversation/new",
    });
    await attach(IMAGE);
    await screen.findByTestId("conversation-image");
    await send("Look");
    expect(await screen.findByRole("button", { name: "Retry" })).toBeTruthy();

    await fireEvent.press(screen.getByText(/Reader/));
    await fireEvent.press(await screen.findByText("Plain"));
    await act(() => router.back());

    expect(await screen.findByText(/the selected model does not accept them/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });
});
