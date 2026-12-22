import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import type { AIProfileForm } from "./ai-profile-form-fields";
import { isSecretSentOverPlainHttp } from "./plain-http-base-url";

export type AIProfilePlainHttpWarningProps = {
  form: AIProfileForm;
  hasStoredKey: boolean;
};

export function AIProfilePlainHttpWarning({ form, hasStoredKey }: AIProfilePlainHttpWarningProps) {
  const { _ } = useLingui();

  return (
    <form.Subscribe selector={(state) => isSecretSentOverPlainHttp(state.values, hasStoredKey)}>
      {(isShown) =>
        isShown ? <p className="text-level-3 text-sm">{_(msg`settings.ai.profiles.plain-http.warning`)}</p> : null
      }
    </form.Subscribe>
  );
}
