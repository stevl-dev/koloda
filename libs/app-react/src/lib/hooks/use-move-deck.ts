import { AppError } from "@koloda/app";
import { queriesAtom, useWriteMutation } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";

type MoveDeckVariables = { id: string; parentId: string | null };
type UpdateDeck = NonNullable<ReturnType<Queries["updateDeckMutation"]>["mutationFn"]>;

export function useMoveDeck() {
  const queryClient = useQueryClient();
  const { getDeckQuery, updateDeckMutation } = useAtomValue(queriesAtom);
  const { mutationFn: update } = updateDeckMutation();

  return useWriteMutation<Awaited<ReturnType<UpdateDeck>>, AppError, MoveDeckVariables, unknown>(
    {
      mutationFn: async ({ id, parentId }: MoveDeckVariables, context) => {
        // WHY: the other values are read fresh, so a move never writes back a title or preset another device just
        // changed. The read runs inside the mutation, so its failure shows where a failed move does.
        const fresh = await queryClient.fetchQuery({ ...getDeckQuery(id), staleTime: 0 });
        if (!fresh) throw new AppError("not-found.decks.update.deck", `Deck id: ${id}`);
        if (!update) throw new Error("updateDeckMutation has no mutationFn");
        const { title, notes, description, algorithmId, templateId } = fresh;
        return update({ id, values: { title, notes, description, algorithmId, templateId, parentId } }, context);
      },
    },
    ["decks"],
  );
}
