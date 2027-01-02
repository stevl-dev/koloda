import { createContext, useCallback, useContext, useRef, useState } from "react";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";
import { Button } from "./button";
import type { ButtonKind } from "./button";
import { LayersHost } from "./layers";
import { Sheet } from "./sheet";

export type SheetQuestion = {
  title: string;
  isTitleHidden?: boolean;
  message?: string;
  // Side by side, or one under another.
  layout: "row" | "column";
  actions: { label: string; kind: ButtonKind; onPress?: () => void }[];
  /** The sheet closed without an answer. */
  onDismiss?: () => void;
};

const AskContext = createContext<((question: SheetQuestion) => void) | null>(null);

export function useAskInSheet(): (question: SheetQuestion) => void {
  const ask = useContext(AskContext);
  if (!ask) throw new Error("A question needs `SheetRoot` above it");
  return ask;
}

export type SheetRootProps = {
  children: ReactNode;
};

/** Shows the sheets of the app, and the questions that screens ask with a function call, one at a time. */
export function SheetRoot({ children }: SheetRootProps) {
  const { muted } = useAppColors();
  const [question, setQuestion] = useState<SheetQuestion | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  // INVARIANT: a question is answered once; a second tap in the same frame finds it closed.
  const isWaiting = useRef(false);

  const ask = useCallback((next: SheetQuestion) => {
    isWaiting.current = true;
    setQuestion(next);
    setIsOpen(true);
  }, []);
  const answer = (run?: () => void) => {
    if (!isWaiting.current) return;
    isWaiting.current = false;
    setIsOpen(false);
    run?.();
  };

  return (
    // WHY: outside the layers, so a sheet can ask a question too.
    <AskContext.Provider value={ask}>
      <LayersHost>
        {children}
        {question && (
          <Sheet
            isOpen={isOpen}
            title={question.title}
            isTitleHidden={question.isTitleHidden}
            onClose={() => answer(question.onDismiss)}
          >
            {question.message && <Text style={[styles.message, { color: muted }]}>{question.message}</Text>}
            <View style={question.layout === "row" ? styles.row : styles.column}>
              {question.actions.map(({ label, kind, onPress }) => (
                <View key={label} style={question.layout === "row" && styles.half}>
                  <Button label={label} kind={kind} onPress={() => answer(onPress)} />
                </View>
              ))}
            </View>
          </Sheet>
        )}
      </LayersHost>
    </AskContext.Provider>
  );
}

const styles = StyleSheet.create({
  message: { fontSize: 16, lineHeight: 24 },
  row: { flexDirection: "row", gap: 12, paddingTop: 8 },
  column: { gap: 12, paddingTop: 8 },
  half: { flex: 1 },
});
