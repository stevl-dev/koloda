import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { useMobileQueries } from "../host/queries-context";
import { Button } from "../parts/button";
import { ListRow } from "../parts/list-row";
import { Pinned } from "../parts/pinned";
import { StateMessage } from "../parts/state-message";
import type { DecksListProps } from "./decks-list";
import { ListFailed, ListLoading } from "./list-states";
import { useHeaderScroll } from "./use-header-scroll";

export function DecksList({ onOpenDeck, onAdd }: DecksListProps) {
  const { _ } = useLingui();
  const { getDecksQuery } = useMobileQueries();
  const { data, error, refetch, isRefetching } = useQuery(getDecksQuery());
  const onScroll = useHeaderScroll();

  if (error) return <ListFailed message={_(msg`mobile.decks.error`)} onRetry={() => void refetch()} />;

  return (
    <View style={styles.screen}>
      <View style={styles.list}>
        {!data ? (
          <ListLoading />
        ) : data.length === 0 ? (
          <StateMessage
            icon="tab_decks"
            title={_(msg`mobile.decks.empty`)}
            text={_(msg`mobile.decks.empty-hint`)}
            refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />}
          />
        ) : (
          <FlatList
            data={data}
            keyExtractor={(deck) => deck.id}
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            onScroll={onScroll}
            renderItem={({ item }) => <ListRow title={item.title} onPress={() => onOpenDeck(item.id)} />}
          />
        )}
      </View>
      <Pinned>
        <Button label={_(msg`mobile.decks.new`)} kind="main" icon="part_add" onPress={onAdd} />
      </Pinned>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { flex: 1 },
});
