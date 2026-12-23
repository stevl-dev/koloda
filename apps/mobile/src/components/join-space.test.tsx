import { langAtom } from "@koloda/core-react";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { createStore, Provider as JotaiProvider } from "jotai";
import { createMobileQueries } from "../host/queries";
import { MobileQueriesContext } from "../host/queries-context";
import { activateLanguage } from "../i18n";
import { fakeFacade } from "../test/fake-facade";
import type { FakeFacadeOverrides } from "../test/fake-facade";
import { JoinSpace } from "./join-space";

const SPACE = { spaceName: "Home", counts: { decks: 2, cards: 40, reviews: 300 }, bytes: 2_500_000 };

async function renderJoin(overrides: FakeFacadeOverrides) {
  activateLanguage("en");
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
  });
  const store = createStore();
  store.set(langAtom, "en");
  await render(
    <I18nProvider i18n={i18n}>
      <JotaiProvider store={store}>
        <QueryClientProvider client={client}>
          <MobileQueriesContext.Provider value={createMobileQueries(fakeFacade(overrides))}>
            <JoinSpace />
          </MobileQueriesContext.Provider>
        </QueryClientProvider>
      </JotaiProvider>
    </I18nProvider>,
  );
}

async function fillAndPreview(deviceName = "Test phone") {
  await fireEvent.changeText(await screen.findByLabelText("Server address"), "https://sync.example");
  await fireEvent.changeText(screen.getByLabelText("Pairing code"), "ABCD-1234");
  await fireEvent.changeText(screen.getByLabelText("Device name"), deviceName);
  await fireEvent.press(screen.getByText("Show the space"));
}

describe("JoinSpace", () => {
  it("previews the space the code joins, then joins it with this device's name", async () => {
    const syncPreview = jest.fn((_data: string) => Promise.resolve(JSON.stringify(SPACE)));
    const syncJoin = jest.fn((_data: string) => Promise.resolve(JSON.stringify({ mode: "untouchedSeed" })));
    await renderJoin({
      getSettings: () => Promise.resolve(JSON.stringify({ content: { language: "ru" } })),
      syncPreview,
      syncJoin,
    });

    await fillAndPreview();

    expect(await screen.findByText("Home")).toBeTruthy();
    expect(screen.getByText("Decks 2 · Cards 40 · Reviews 300")).toBeTruthy();
    expect(JSON.parse(syncPreview.mock.calls[0][0])).toEqual({ serverUrl: "https://sync.example", code: "ABCD-1234" });
    expect(syncJoin).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText("Join"));

    const joined = JSON.parse(syncJoin.mock.calls[0][0]);
    expect(joined).toMatchObject({ serverUrl: "https://sync.example", code: "ABCD-1234", deviceName: "Test phone" });
    expect(joined.settings.interface.language).toBe("ru");
    expect(joined.settings.learning).toBeTruthy();
  });

  it("shows a large space's size in gigabytes", async () => {
    await renderJoin({ syncPreview: () => Promise.resolve(JSON.stringify({ ...SPACE, bytes: 2_500_000_000 })) });

    await fillAndPreview();

    expect(await screen.findByText("Size: 2.5 GB")).toBeTruthy();
  });

  it("refuses a name the server would refuse, saying the limit, before the server sees the code", async () => {
    const syncPreview = jest.fn((_data: string) => Promise.resolve(JSON.stringify(SPACE)));
    await renderJoin({ syncPreview });

    await fillAndPreview("n".repeat(101));

    expect(await screen.findByText("Name can't be longer than 100 characters")).toBeTruthy();
    expect(syncPreview).not.toHaveBeenCalled();

    await fillAndPreview("n".repeat(100));

    expect(await screen.findByText("Home")).toBeTruthy();
  });

  it("joins without the spaces around what was entered", async () => {
    const syncJoin = jest.fn((_data: string) => Promise.resolve(JSON.stringify({ mode: "untouchedSeed" })));
    await renderJoin({
      getSettings: () => Promise.resolve("null"),
      syncPreview: () => Promise.resolve(JSON.stringify(SPACE)),
      syncJoin,
    });

    await fillAndPreview("  Test phone ");
    await fireEvent.press(await screen.findByText("Join"));

    expect(JSON.parse(syncJoin.mock.calls[0][0]).deviceName).toBe("Test phone");
  });

  it("names an iPhone after its kind, as iOS does", async () => {
    await renderJoin({});

    expect((await screen.findByLabelText("Device name")).props.value).toBe("iPhone");
  });

  it("says the code is wrong when the server refuses it", async () => {
    const rejection = { tag: "App", inner: { code: "sync.pairing-failed" } };
    await renderJoin({ syncPreview: () => Promise.reject(rejection) });

    await fillAndPreview();

    expect(await screen.findByText("The pairing code is wrong, expired, or already used")).toBeTruthy();
  });
});
