import { useHotkeysSettings } from "@koloda/core-react";
import { normalizeTags } from "@koloda/srs";
import {
  Button,
  CloseIcon,
  dispatchKey,
  FieldGroup,
  formLayoutSection,
  Label,
  matchesAnyTextFieldHotkey,
  Popover,
  tokenFieldToken,
} from "@koloda/ui";
import type { TWVProps } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useId, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { ComboBox, Input, ListBox, ListBoxItem, Tag, TagGroup, TagList } from "react-aria-components";
import type { Key } from "react-aria-components";
import { tv } from "tailwind-variants";

const cardTagsField = tv({
  base: "flex flex-col",
  variants: {
    layout: {
      form: formLayoutSection(),
    },
  },
});

const cardTagsBox = tv({
  base: "flex-wrap gap-1 min-h-10 p-1.5",
  variants: {
    layout: {
      form: "grow",
    },
  },
});

const cardTagsInput = "grow min-w-24 h-6 px-1 bg-transparent focus:outline-none placeholder:text-input-placeholder";

const cardTagsSuggestion = [
  "mx-1 py-2 px-2 outline-none rounded-lg cursor-default select-none truncate",
  "focus:bg-picker-item-hover",
].join(" ");

function isSuggested(tag: string, typed: string) {
  const prefix = typed.trim().toLowerCase();
  return !!prefix && tag.toLowerCase().startsWith(prefix);
}

type CardTagsFieldProps = TWVProps<typeof cardTagsField> & {
  value: string[];
  onChange: (tags: string[]) => void;
  suggestions?: string[];
  label?: string;
};

/**
 * An entry's tags as chips, with an input that adds them. Whitespace, Enter, leaving the input, or picking a suggestion
 * turns the typed text into tags; suggestions are the library tags that start with it.
 */
export function CardTagsField({ value, onChange, suggestions = [], label, variants }: CardTagsFieldProps) {
  const { _ } = useLingui();
  const { form, ui } = useHotkeysSettings();
  const labelId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [inputValue, setInputValue] = useState("");

  const add = (text: string) => {
    const tags = normalizeTags([...value, text]);
    if (tags.length !== value.length) onChange(tags);
  };

  const handleInputChange = (text: string) => {
    // WHY: a space ends a tag, as in Anki; text pasted with spaces becomes several tags at once.
    const end = text.search(/\s\S*$/);
    if (end === -1) return setInputValue(text);
    add(text.slice(0, end));
    setInputValue(text.slice(end).trim());
  };

  const commit = () => {
    if (inputValue.trim()) add(inputValue);
    setInputValue("");
  };

  const choices = useMemo(() => {
    const chosen = new Set(value.map((tag) => tag.toLowerCase()));
    return suggestions.filter((tag) => !chosen.has(tag.toLowerCase())).map((tag) => ({ id: tag }));
  }, [value, suggestions]);

  const handlePick = (key: Key | null) => {
    if (key === null) return;
    add(String(key));
    setInputValue("");
  };

  // WHY: a capture handler, so Enter commits before the ComboBox or a form sees it. With a suggestion highlighted,
  // the ComboBox picks it instead; a plain Enter with text typed adds it and does not submit the form.
  // The app's submit and save hotkeys fire after this handler, so they commit here too and then see the tag. Other
  // chords do not: Ctrl+A or Ctrl+V edits the text still being typed.
  const handleKeyDownCapture = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== inputRef.current) return;
    if (e.key === "Enter" && !inputRef.current.hasAttribute("aria-activedescendant")) {
      const hasText = !!inputValue.trim();
      commit();
      if (hasText && !e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault();
    } else if (matchesAnyTextFieldHotkey(e.nativeEvent, [...ui.submit, ...form.submit])) {
      commit();
    }
    // WHY: the suggestions close as on Escape, which the ComboBox handles by itself. Stopped here, the key does not
    // reach the app's Close popover, which would close the dialog around the field instead.
    const isListOpen = inputRef.current.getAttribute("aria-expanded") === "true";
    if (isListOpen && e.key !== "Escape" && matchesAnyTextFieldHotkey(e.nativeEvent, ui.close)) {
      e.preventDefault();
      e.stopPropagation();
      dispatchKey(inputRef, "Escape");
    }
    if (e.key === "Backspace" && !inputValue && value.length > 0) {
      e.preventDefault();
      onChange(value.slice(0, -1));
    }
  };

  const handleRemove = (keys: Set<Key>) => {
    onChange(value.filter((tag) => !keys.has(tag)));
    inputRef.current?.focus();
  };

  return (
    <div className={cardTagsField(variants)}>
      <Label id={labelId} variants={variants}>
        {label ?? _(msg`card.tags.label`)}
      </Label>
      <FieldGroup
        variants={{ style: "input", isFocusable: true, class: cardTagsBox(variants) }}
        onKeyDownCapture={handleKeyDownCapture}
      >
        {value.length > 0 && (
          <TagGroup aria-labelledby={labelId} onRemove={handleRemove}>
            <TagList className="contents">
              {value.map((tag) => (
                <Tag
                  key={tag}
                  id={tag}
                  textValue={tag}
                  className={tokenFieldToken({ class: "focus-ring flex flex-row items-center gap-0.5 py-0.5" })}
                >
                  {tag}
                  <Button
                    slot="remove"
                    variants={{ style: "ghost", size: "none", class: "p-0.5" }}
                    aria-label={_(msg`card.tags.remove`)}
                  >
                    <CloseIcon className="size-3 min-w-3" strokeWidth={2.5} aria-hidden="true" />
                  </Button>
                </Tag>
              ))}
            </TagList>
          </TagGroup>
        )}
        <ComboBox
          className="contents"
          aria-labelledby={labelId}
          // WHY: the ComboBox filters these, not the component: it builds a controlled list a render late, so a list
          // that turns non-empty as the first letter is typed would not open.
          defaultItems={choices}
          defaultFilter={isSuggested}
          inputValue={inputValue}
          onInputChange={handleInputChange}
          value={null}
          onChange={handlePick}
          onBlur={commit}
          allowsCustomValue
        >
          <Input className={cardTagsInput} placeholder={_(msg`card.tags.placeholder`)} ref={inputRef} />
          <Popover variants={{ class: "min-w-48 max-w-96" }} placement="bottom start">
            <ListBox className="py-1 max-h-64 overflow-y-auto outline-none">
              {(item: { id: string }) => <ListBoxItem className={cardTagsSuggestion}>{item.id}</ListBoxItem>}
            </ListBox>
          </Popover>
        </ComboBox>
      </FieldGroup>
    </div>
  );
}
