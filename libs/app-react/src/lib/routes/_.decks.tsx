import { ERROR_MESSAGES, formatAppError } from "@koloda/app";
import { queriesAtom, useWriteMutation } from "@koloda/core-react";
import { AddDeck, DeckTreeList } from "@koloda/srs-react";
import { ErrorMessage, QueryState } from "@koloda/ui";
import { Layout, layoutSidebarItemLink, Link, useMotionSetting, useRouteFocus } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import type { ComponentProps } from "react";

export const Route = createFileRoute("/_/decks")({
  component: DecksRoute,
  loader: async ({ context: { queryClient, queries } }) => {
    const { getDecksQuery } = queries;
    await queryClient.ensureQueryData(getDecksQuery());
    return { title: msg`title.decks` };
  },
});

function DecksRoute() {
  const ref = useRouteFocus();
  const { _ } = useLingui();
  const queryClient = useQueryClient();
  const { getDecksQuery, getDeckQuery, updateDeckMutation } = useAtomValue(queriesAtom);
  const isMotionOn = useMotionSetting();
  const query = useQuery(getDecksQuery());
  const move = useWriteMutation(updateDeckMutation(), ["decks"]);

  // WHY: the other values are read fresh, so a move never writes back a title or preset another device just changed.
  const handleMove: NonNullable<ComponentProps<typeof DeckTreeList>["onMove"]> = async (deck, parentId) => {
    move.reset();
    const fresh = await queryClient.fetchQuery({ ...getDeckQuery(deck.id), staleTime: 0 });
    if (!fresh) return;
    const { title, notes, algorithmId, templateId } = fresh;
    move.mutate({ id: deck.id, values: { title, notes, algorithmId, templateId, parentId } });
  };

  return (
    <>
      <Layout.Sidebar>
        <Layout.Header variants={{ type: "sidebar" }}>
          <Layout.H1>{_(msg`decks.title`)}</Layout.H1>
          <AddDeck />
        </Layout.Header>
        <Layout.Container ref={ref} tabIndex={-1}>
          {move.error && (
            <div className="p-4">
              <ErrorMessage {...formatAppError(move.error, _, ERROR_MESSAGES["db.update"])} />
            </div>
          )}
          <QueryState query={query}>
            {(data) => (
              <DeckTreeList
                decks={data}
                onMove={handleMove}
                renderLink={({ id, title }) => (
                  <Link
                    className={layoutSidebarItemLink}
                    draggable={false}
                    to="/decks/$deckId"
                    params={{ deckId: id }}
                    viewTransition={isMotionOn}
                  >
                    <Layout.SidebarItemLinkContent>{title}</Layout.SidebarItemLinkContent>
                  </Link>
                )}
              />
            )}
          </QueryState>
        </Layout.Container>
      </Layout.Sidebar>
      <Layout.Content>
        <Outlet />
      </Layout.Content>
    </>
  );
}
