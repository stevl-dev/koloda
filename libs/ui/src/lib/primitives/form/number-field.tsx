import { useContext, useRef, useState } from "react";
import { Button, NumberField as ReactAriaNumberField, NumberFieldStateContext } from "react-aria-components";
import type { ButtonProps, NumberFieldProps as ReactAriaNumberFieldProps } from "react-aria-components";
import { tv } from "tailwind-variants";
import { AddIcon } from "../../icons/add-icon";
import { MinusIcon } from "../../icons/minus-icon";
import type { TWVProps } from "../../types";
import { AnimatedNumber } from "../animations/number";
import { button } from "./button";
import { FieldGroup, fieldGroup } from "./field-group";
import { TextFieldInput, textField, textFieldInput } from "./text-field";
import type { TextFieldInputProps } from "./text-field";

const numberField = tv({ extend: textField });

// WHY: with no fraction digits React Aria rejects a typed decimal separator, so a typed 1.5 never reaches a save.
// Options passed to `NumberField` replace its own, so `useGrouping: false` is repeated.
export const WHOLE_NUMBER_FORMAT: Intl.NumberFormatOptions = { useGrouping: false, maximumFractionDigits: 0 };

export type NumberFieldProps = ReactAriaNumberFieldProps & TWVProps<typeof numberField>;

export function NumberField({ variants, ...props }: NumberFieldProps) {
  return <ReactAriaNumberField className={numberField(variants)} formatOptions={{ useGrouping: false }} {...props} />;
}

const numberFieldGroup = tv({
  extend: fieldGroup,
  base: "overflow-hidden",
  variants: {
    size: {
      default: "max-w-48",
    },
  },
  defaultVariants: { size: "default", style: "input", isFocusable: true },
});

type NumberFieldGroupProps = Omit<TextFieldInputProps, "variants"> & TWVProps<typeof numberFieldGroup>;

function NumberFieldGroup({ variants, ...props }: NumberFieldGroupProps) {
  return (
    <FieldGroup className={numberFieldGroup(variants)}>
      <NumberFieldDecrement>
        <MinusIcon className="size-4 min-w-4" strokeWidth={2} aria-hidden="true" />
      </NumberFieldDecrement>
      <NumberFieldInput {...props} />
      <NumberFieldIncrement>
        <AddIcon className="size-4 min-w-4" strokeWidth={2} aria-hidden="true" />
      </NumberFieldIncrement>
    </FieldGroup>
  );
}

const numberFieldInput = tv({
  extend: textFieldInput,
  base: "w-auto px-1 leading-[1em]",
  variants: {
    caret: {
      visible: "caret-fg-level-1",
      hidden: "caret-transparent",
    },
    layer: {
      // WHY: the input's own text stays transparent under the animated number, so only the background can show a
      // selection. It is the system's highlight color, not a token, to look like a selection anywhere else.
      input: "spin-hide text-transparent selection:text-transparent selection:bg-[color:Highlight]",
      display: "pointer-events-none",
    },
  },
  defaultVariants: {
    style: "group",
    content: "number",
  },
});

type NumberFieldInputProps = TWVProps<typeof numberFieldInput> & TextFieldInputProps;

function NumberFieldInput(props: NumberFieldInputProps) {
  const state = useContext(NumberFieldStateContext);
  const inputRef = useRef<HTMLInputElement>(null);
  const [isAnimated, setIsAnimated] = useState(true);
  const [isCaretVisible, setIsCaretVisible] = useState(true);

  const handleInputChange: React.ChangeEventHandler<HTMLInputElement> = () => {
    setIsAnimated(false);
    queueMicrotask(() => setIsAnimated(true));
  };

  // WHY: an emptied field commits NaN on blur as on Enter, so its owner reports or ignores it.
  // Snapping to `minValue` on blur silently saved the minimum instead of the field's error.
  const numberValue = state?.numberValue ?? Number.NaN;
  const isEmpty = Number.isNaN(numberValue);

  return (
    <div className="relative grid [grid-template-areas:'overlap'] *:[grid-area:overlap]">
      <TextFieldInput
        className={numberFieldInput({ caret: isCaretVisible ? "visible" : "hidden", layer: "input" })}
        style={{ fontKerning: "none" }}
        ref={inputRef}
        onChange={handleInputChange}
        {...props}
      />
      <AnimatedNumber
        className={numberFieldInput({ layer: "display", class: isEmpty && "invisible" })}
        value={isEmpty ? 0 : numberValue}
        format={{ useGrouping: false }}
        aria-hidden="true"
        animated={isAnimated}
        onAnimationsStart={() => setIsCaretVisible(false)}
        onAnimationsFinish={() => setIsCaretVisible(true)}
        willChange
      />
    </div>
  );
}

const numberFieldButton = button({
  size: "none",
  style: "ghost",
  class: "h-full px-2 rounded-none hover:bg-transparent hover:text-level-1",
});

function NumberFieldIncrement(props: ButtonProps) {
  return <Button className={numberFieldButton} slot="increment" {...props} />;
}

function NumberFieldDecrement(props: ButtonProps) {
  return <Button className={numberFieldButton} slot="decrement" {...props} />;
}

NumberField.Group = NumberFieldGroup;
