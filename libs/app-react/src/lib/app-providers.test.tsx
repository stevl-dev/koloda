import { queriesAtom } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import { i18n } from "@lingui/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createHashHistory, createRootRoute } from "@tanstack/react-router";
import { act, render, screen, waitFor } from "@testing-library/react";
import { createStore } from "jotai";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "./app-providers";

vi.mock("./routeTree.gen", () => ({ routeTree: createRootRoute({ component: DeckScreen }) }));

function OpenedDeck() {
  const { data } = useQuery({ queryKey: ["deck"], queryFn: async () => "Spanish" });
  return <p data-testid="deck">{data}</p>;
}

/** A screen over a local database that always answers at once. */
function DeckScreen() {
  const [isOpen, setIsOpen] = useState(false);
  const { mutate, status } = useMutation({ mutationFn: async () => undefined });
  return (
    <>
      <button onClick={() => mutate()}>grade</button>
      <button onClick={() => setIsOpen(true)}>open</button>
      <p data-testid="save">{status}</p>
      {isOpen && <OpenedDeck />}
    </>
  );
}

describe("AppProviders", () => {
  // WHY: the library's online state is shared by every test file of this worker.
  afterEach(() => act(() => void window.dispatchEvent(new Event("online"))));

  it("reads and saves while the computer is offline", async () => {
    const store = createStore();
    store.set(queriesAtom, {} as Queries);
    render(
      <AppProviders
        store={store}
        history={createHashHistory()}
        activateLanguage={async () => i18n.loadAndActivate({ locale: "en", messages: {} })}
        getLanguage={() => "en"}
      />,
    );
    await screen.findByRole("button", { name: "grade" });

    act(() => void window.dispatchEvent(new Event("offline")));
    act(() => screen.getByRole("button", { name: "grade" }).click());
    act(() => screen.getByRole("button", { name: "open" }).click());

    await waitFor(() => expect(screen.getByTestId("save").textContent).toBe("success"));
    await waitFor(() => expect(screen.getByTestId("deck").textContent).toBe("Spanish"));
  });
});
