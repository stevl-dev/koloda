import { Select } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useAtomValue, useSetAtom } from "jotai";
import { useMemo } from "react";
import { cardTagChoices } from "../cards/card-rules";
import { DeckDepthDots } from "../decks/deck-depth-dots";
import { chooseLessonTagAtom } from "./lesson-actions";
import { lessonRequestAtom, lessonSetupAtom } from "./lesson-selectors";

// WHY: a select key is a string, so no tag needs a key of its own; a tag has no whitespace, so none can take this.
const NO_TAG_KEY = " none";

// WHY: faded, so the choice of every card stands apart from the tags.
const noTagLabel = "block truncate text-level-3";

type TagOption = { id: string; label: string; depth: number };

/** Narrows the lesson to a tag of its decks' cards (LESSONS.md §Narrowing to a Tag), or to none for every card. */
export function LessonInitTag() {
  const { _ } = useLingui();
  const setup = useAtomValue(lessonSetupAtom);
  const request = useAtomValue(lessonRequestAtom);
  const chooseTag = useSetAtom(chooseLessonTagAtom);
  const noTag = _(msg`lesson.init.tag.none`);
  const tags = setup?.tags;

  const options = useMemo<TagOption[]>(
    () => [
      { id: NO_TAG_KEY, label: noTag, depth: 0 },
      ...cardTagChoices([{ tags: tags ?? [] }]).map(({ tag, label, depth }) => ({ id: tag, label, depth })),
    ],
    [tags, noTag],
  );

  if (!tags?.length) return null;

  return (
    <Select
      variants={{ class: "self-stretch mb-4" }}
      label={_(msg`lesson.init.tag.label`)}
      items={options}
      value={request?.tag ?? NO_TAG_KEY}
      onChange={(key) => {
        if (typeof key === "string") chooseTag(key === NO_TAG_KEY ? null : key);
      }}
    >
      {({ id, label, depth }) => (
        <Select.ListBoxItem textValue={id === NO_TAG_KEY ? label : id} key={id}>
          {id === NO_TAG_KEY ? (
            <span className={noTagLabel}>{label}</span>
          ) : (
            <span className="flex flex-row min-w-0">
              {/* WHY: the list shows a tag's last part after one dot per level; the select's button shows it whole. */}
              <span className="contents [button_&]:hidden">
                <DeckDepthDots depth={depth} />
                <span className="truncate">{label}</span>
              </span>
              <span className="hidden [button_&]:block truncate">{id}</span>
            </span>
          )}
        </Select.ListBoxItem>
      )}
    </Select>
  );
}
