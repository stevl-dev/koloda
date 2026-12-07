import { queriesAtom, queryKeys } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import type { Deck } from "@koloda/srs";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { describe, expect, it } from "vitest";
import { createDeck, createQueryClient } from "../../test/test-helpers";
import { LessonIntroFinish } from "./lesson-intro-finish";

i18n.loadAndActivate({ locale: "en", messages: {} });

function renderFinish(decks: Deck[]) {
  const store = createStore();
  store.set(queriesAtom, {
    getDecksQuery: () => ({ queryKey: queryKeys.decks.all(), queryFn: async () => decks }),
  } as Partial<Queries> as Queries);

  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={createQueryClient()}>
        <JotaiProvider store={store}>
          <LessonIntroFinish />
        </JotaiProvider>
      </QueryClientProvider>
    </I18nProvider>,
  );
}

describe("LessonIntroFinish", () => {
  it.each([
    { library: "has decks", decks: [createDeck()], nextStep: "lesson.intro.finish.next-study-deck" },
    { library: "has no deck", decks: [], nextStep: "lesson.intro.finish.next-create-deck" },
  ])("points at the next step when the library $library", async ({ decks, nextStep }) => {
    renderFinish(decks);

    expect(await screen.findByText(nextStep)).toBeTruthy();
  });
});
