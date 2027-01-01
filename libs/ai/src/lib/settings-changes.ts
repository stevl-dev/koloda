import { z } from "zod";

/**
 * The settings `change_settings` may change, and how a list of changes is saved.
 * The tool's executor and the chat's Undo save changes with the same function.
 * Rules: `docs/specs/ASSISTANT-SETTINGS-CHANGES.md`.
 */

const dailyLimitCap = z.int().min(0).nullable();

// INVARIANT: these lists repeat `LOCALES`, `SCHEMES`, `LIGHT_THEMES`, `DARK_THEMES`, and `MOTION_SETTINGS` in
// `@koloda/app` settings-interface.ts, which the root barrel cannot import (libs/ai README). A test pins them.
export const INTERFACE_LANGUAGES = ["en", "ru"] as const;
export const INTERFACE_SCHEMES = ["light", "dark", "system"] as const;
export const INTERFACE_LIGHT_THEMES = ["atom-one-light", "github-light", "kolibri-light"] as const;
export const INTERFACE_DARK_THEMES = ["atom-one-dark", "github-dark", "kolibri-dark"] as const;
export const INTERFACE_MOTION = ["on", "off", "system"] as const;
// INVARIANT: repeats `TYPED_ANSWER_DIFF_STYLES` in `@koloda/app` settings-learning.ts, under the same pin test.
export const LEARNING_TYPED_ANSWER_DIFFS = ["off", "character", "word"] as const;

// WHY: each value is checked only for its shape here. The whole row goes through the host's own settings save,
// which applies every rule the settings screen applies, such as a counted limit not above Total.
export const SETTINGS_CHANGE_FIELDS = {
  "learning.dailyLimits.total": dailyLimitCap,
  "learning.dailyLimits.untouched.value": dailyLimitCap,
  "learning.dailyLimits.untouched.counts": z.boolean(),
  "learning.dailyLimits.learn.value": dailyLimitCap,
  "learning.dailyLimits.learn.counts": z.boolean(),
  "learning.dailyLimits.review.value": dailyLimitCap,
  "learning.dailyLimits.review.counts": z.boolean(),
  "learning.dayStartsAt": z.string(),
  "learning.learnAheadLimit": z.tuple([z.int(), z.int()]),
  "learning.defaults.algorithm": z.uuid(),
  "learning.defaults.template": z.uuid(),
  "learning.typedAnswer.diff": z.enum(LEARNING_TYPED_ANSWER_DIFFS),
  "learning.typedAnswer.matchCase": z.boolean(),
  "learning.typedAnswer.matchAccents": z.boolean(),
  "learning.typedAnswer.matchPunctuation": z.boolean(),
  "learning.typedAnswer.matchInnerWhitespace": z.boolean(),
  "interface.language": z.enum(INTERFACE_LANGUAGES),
  "interface.scheme": z.enum(INTERFACE_SCHEMES),
  "interface.lightTheme": z.enum(INTERFACE_LIGHT_THEMES),
  "interface.darkTheme": z.enum(INTERFACE_DARK_THEMES),
  "interface.motion": z.enum(INTERFACE_MOTION),
  "interface.dateFormat": z.string(),
  "interface.timeFormat": z.string(),
} as const satisfies Record<string, z.ZodType>;

export type SettingsChangeField = keyof typeof SETTINGS_CHANGE_FIELDS;

export const SETTINGS_CHANGE_FIELD_NAMES = Object.keys(SETTINGS_CHANGE_FIELDS) as [
  SettingsChangeField,
  ...SettingsChangeField[],
];

/** The settings rows a change may touch. */
export type SettingsChangeRow = "learning" | "interface";

export type SettingsChange = { field: SettingsChangeField; from: unknown; to: unknown };

/** One value of a host's settings write: `path` is the keys that lead to it inside the row. */
export type SettingsRowValue = { name: SettingsChangeRow; path: string[]; value: unknown };

export function splitSettingsChangeField(field: SettingsChangeField): { row: SettingsChangeRow; path: string[] } {
  const [row, ...path] = field.split(".");
  return { row: row as SettingsChangeRow, path };
}

type SettingsValue = { field: SettingsChangeField; value: unknown };

type SettingsDefaultsSource = {
  getAlgorithms: () => Promise<Array<{ id: string }>>;
  getTemplates: () => Promise<Array<{ id: string }>>;
};

// WHY: the host's settings save checks only the shape of a default's id, so a change and its Undo both check here that
// the preset or template still exists.
export async function assertSettingsDefaultsExist(
  values: SettingsValue[],
  { getAlgorithms, getTemplates }: SettingsDefaultsSource,
): Promise<void> {
  const algorithm = values.find(({ field }) => field === "learning.defaults.algorithm");
  if (algorithm && !(await getAlgorithms()).some(({ id }) => id === algorithm.value)) {
    throw new Error(`Algorithm not found: ${algorithm.value}`);
  }
  const template = values.find(({ field }) => field === "learning.defaults.template");
  if (template && !(await getTemplates()).some(({ id }) => id === template.value)) {
    throw new Error(`Template not found: ${template.value}`);
  }
}

/** Save the values together, and return the change each one made; a value that already matched made none. */
// INVARIANT: the host saves the values, and reads the ones they replace, in one transaction. A read here before the
// save would miss a change that another call, an Undo, or a sync makes in between.
export async function saveSettingsValues(
  values: SettingsValue[],
  save: (values: SettingsRowValue[]) => Promise<unknown[]>,
): Promise<SettingsChange[]> {
  const replaced = await save(
    values.map(({ field, value }) => {
      const { row, path } = splitSettingsChangeField(field);
      return { name: row, path, value };
    }),
  );
  return values
    .map(({ field, value }, index) => ({ field, from: replaced[index], to: value }))
    .filter(({ from, to }) => JSON.stringify(from) !== JSON.stringify(to));
}

const settingsChangesOutputSchema = z.object({
  changes: z.array(z.object({ field: z.enum(SETTINGS_CHANGE_FIELD_NAMES), from: z.unknown(), to: z.unknown() })),
});

/** The changes a recorded `change_settings` output lists, or null for any other shape. */
export function parseSettingsChanges(output: unknown): SettingsChange[] | null {
  const parsed = settingsChangesOutputSchema.safeParse(output);
  return parsed.success ? (parsed.data.changes as SettingsChange[]) : null;
}
