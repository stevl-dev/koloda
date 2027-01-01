import { formatAppError } from "@koloda/app";
import { useWriteMutation } from "@koloda/core-react";
import type { Card } from "@koloda/srs";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { ActionButton } from "./action-button";

export type SuspendCardsProps = {
  cards: Pick<Card, "id" | "isSuspended">[];
};

/** One button that suspends the cards, or unsuspends them when all of them are (CARDS.md §Suspending Cards). */
export function SuspendCards({ cards }: SuspendCardsProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { setCardsSuspendedMutation } = useMobileQueries();
  const { mutate, error, isPending } = useWriteMutation(setCardsSuspendedMutation(), ["cards"]);
  // WHY: `every` holds for no cards too; with none selected the disabled button still reads "Suspend".
  const isSuspended = cards.length === 0 || !cards.every((card) => card.isSuspended);

  return (
    <>
      <View style={styles.actions}>
        <ActionButton
          label={isSuspended ? _(msg`mobile.cards.suspend`) : _(msg`mobile.cards.unsuspend`)}
          isDisabled={cards.length === 0 || isPending}
          onPress={() => mutate({ ids: cards.map((card) => card.id), isSuspended })}
        />
      </View>
      {error && (
        <Text accessibilityRole="alert" style={{ color: colors.danger }}>
          {formatAppError(error, _).message}
        </Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", gap: 12 },
});
