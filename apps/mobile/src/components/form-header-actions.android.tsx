import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { usePreventRemove } from "expo-router";
import { useAskInSheet } from "../parts/sheet-root";
import type { FormHeaderActionsProps } from "./form-header-actions";
import { HeaderButton } from "./header-button";

// WHY: the back button, the back gesture and the header's back control all remove the screen, so one guard on removal
// covers each of them.
// INVARIANT: render from a screen inside a stack; the header and the guard need the navigator.
export function FormHeaderActions({ saveLabel, isDirty, isSubmitting, onSave }: FormHeaderActionsProps) {
  const { _ } = useLingui();
  const ask = useAskInSheet();

  usePreventRemove(isDirty, ({ repeat }) =>
    ask({
      title: _(msg`mobile.form.leave.message`),
      layout: "column",
      actions: [
        { label: _(msg`mobile.form.leave.keep-editing`), kind: "main" },
        { label: _(msg`mobile.form.leave.discard-changes`), kind: "redText", onPress: repeat },
      ],
    }),
  );

  return <HeaderButton label={saveLabel} isDisabled={!isDirty || isSubmitting} onPress={onSave} />;
}
