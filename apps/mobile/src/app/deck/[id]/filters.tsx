import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { Stack, useLocalSearchParams } from "expo-router";
import { CardFiltersScreen } from "../../../components/card-filters";

export default function CardFiltersRoute() {
  const { _ } = useLingui();
  const { id } = useLocalSearchParams<{ id: string }>();

  return (
    <>
      <Stack.Screen options={{ title: _(msg`mobile.cards.filters.title`) }} />
      <CardFiltersScreen deckId={id} />
    </>
  );
}
