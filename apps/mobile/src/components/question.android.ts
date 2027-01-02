import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useAskInSheet } from "../parts/sheet-root";
import type { Question } from "./question";

export function useQuestion(): (question: Question) => void {
  const ask = useAskInSheet();

  return ({ title, message, cancelLabel, confirmLabel, onConfirm }) =>
    ask({
      title,
      message,
      layout: "row",
      actions: [
        { label: cancelLabel, kind: "grey" },
        { label: confirmLabel, kind: "red", onPress: onConfirm },
      ],
    });
}

export function useNotice(): (title: string) => void {
  const { _ } = useLingui();
  const ask = useAskInSheet();

  return (title) => ask({ title, layout: "column", actions: [{ label: _(msg`mobile.sheet.close`), kind: "grey" }] });
}
