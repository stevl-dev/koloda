import { queriesAtom } from "@koloda/core-react";
import type { Queries } from "@koloda/core-react";
import type { createStore } from "jotai";
import { createContext, useContext } from "react";
import type { MobileQueries } from "./queries";

// WHY: a context, not `queriesAtom`, which is typed as the whole `Queries`; the app implements only a `Pick` of it.
export const MobileQueriesContext = createContext<MobileQueries | null>(null);

export function useMobileQueries(): MobileQueries {
  const queries = useContext(MobileQueriesContext);
  if (!queries) throw new Error("useMobileQueries needs a MobileQueriesContext provider");
  return queries;
}

// WHY: the shared assistant hooks read `queriesAtom`, typed as the whole `Queries`. They call only the conversation,
// AI profile, and settings queries, which the phone implements.
export function provideSharedQueries(store: ReturnType<typeof createStore>, queries: MobileQueries): void {
  store.set(queriesAtom, queries as unknown as Queries);
}
