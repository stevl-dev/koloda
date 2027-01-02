import { AppError, DEFAULT_LEARNING_SETTINGS, formatAppError, learningSettingsValidation } from "@koloda/app";
import type { ErrorCode } from "@koloda/app";
import { useWriteMutation } from "@koloda/core-react";
import { insertDeckSchema } from "@koloda/srs";
import type { Deck, InsertDeckData } from "@koloda/srs";
import { useLingui } from "@lingui/react";
import { useForm } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useMobileQueries } from "../host/queries-context";

// WHY: errors group by the first segment of their path, so each shows under its field; "form" holds the ones the save
// itself returned.
export type AddDeckErrors = Partial<Record<keyof InsertDeckData | "form", string[]>>;

/** What a new deck starts with; `values` is undefined until the learning settings are read. */
export function useNewDeckValues(): { values?: InsertDeckData; error: Error | null } {
  const { getSettingsQuery } = useMobileQueries();
  const { data, error, isSuccess } = useQuery(getSettingsQuery("learning"));
  if (!isSuccess) return { error };
  // INVARIANT: the choices start on the learning settings' defaults (LEARNING-SETTINGS.md §Defaults).
  const { defaults } = learningSettingsValidation.parse(data?.content ?? DEFAULT_LEARNING_SETTINGS);
  return { values: { title: "", algorithmId: defaults.algorithm, templateId: defaults.template }, error };
}

export type UseAddDeckFormOptions = {
  values: InsertDeckData;
  onAdded: (deck: Deck) => void;
};

export function useAddDeckForm({ values, onAdded }: UseAddDeckFormOptions) {
  const { _ } = useLingui();
  const { addDeckMutation } = useMobileQueries();
  const { mutateAsync } = useWriteMutation(addDeckMutation(), ["decks"]);
  const [errors, setErrors] = useState<AddDeckErrors>({});
  const messageOf = (code: string) => formatAppError(new AppError(code as ErrorCode), _).message;

  const form = useForm({
    defaultValues: values,
    onSubmit: async ({ value }) => {
      const parsed = insertDeckSchema.safeParse(value);
      if (!parsed.success) {
        const next: AddDeckErrors = {};
        for (const issue of parsed.error.issues) {
          const key = String(issue.path[0]) as keyof AddDeckErrors;
          next[key] = [...(next[key] ?? []), messageOf(issue.message)];
        }
        setErrors(next);
        return;
      }
      let deck: Deck;
      try {
        deck = await mutateAsync(parsed.data);
      } catch (error) {
        setErrors({ form: [formatAppError(error, _).message] });
        return;
      }
      onAdded(deck);
    },
  });

  return { form, errors };
}
