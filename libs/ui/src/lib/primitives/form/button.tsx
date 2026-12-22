import type { ComponentProps } from "react";
import { Button as ReactAriaButton } from "react-aria-components";
import { tv } from "tailwind-variants";
import type { TWVProps } from "../../types";

export const button = tv({
  base: [
    "flex flex-row items-center justify-center gap-2",
    "focus-ring whitespace-nowrap cursor-pointer disabled:cursor-default",
    "font-semibold animate-colors",
  ],
  variants: {
    style: {
      inline: [
        "inline-flex bg-transparent text-link",
        "hover:bg-transparent hover:text-link-hover",
        "data-pressed:bg-transparent data-pressed:text-link-hover",
        "disabled:text-disabled",
      ],
      ghost: [
        "bg-transparent text-level-2",
        "hover:bg-button-hover",
        "data-pressed:bg-button-pressed data-pressed:shadow-button-pressed",
        "disabled:text-disabled",
      ],
      bordered: [
        "bg-transparent text-level-2 border-2 border-button-bordered",
        "hover:bg-button-hover disabled:opacity-25 animate-opacity",
        "data-pressed:bg-button-pressed data-pressed:shadow-button-pressed",
      ],
      primary: [
        "bg-button-primary border-2 border-button-primary shadow-button-primary",
        "text-level-2 font-semibold",
        "hover:bg-button-primary-hover",
        "data-pressed:bg-button-pressed data-pressed:shadow-button-pressed",
        "disabled:bg-button-primary-disabled disabled:text-disabled",
      ],
      dashed: [
        "bg-transparent hover:bg-button-hover border-2 border-button-bordered border-dashed text-level-2",
        "hover:bg-button-hover disabled:text-disabled",
        "data-pressed:bg-button-pressed data-pressed:shadow-button-pressed",
      ],
    },
    size: {
      none: "rounded-lg",
      inline: "px-0 rounded-sm",
      default: "h-10 px-4 rounded-lg",
      small: "h-8 px-3 rounded-md",
      icon: "h-10 min-w-10 p-2 rounded-lg",
      smallIcon: "h-8 min-w-8 rounded-md",
      miniIcon: "h-6 min-w-6 rounded-md",
    },
  },
  defaultVariants: {
    size: "default",
  },
});

export type ButtonProps = TWVProps<typeof button> & ComponentProps<typeof ReactAriaButton>;

export function Button({ variants, ...props }: ButtonProps) {
  return <ReactAriaButton className={button(variants)} {...props} />;
}
