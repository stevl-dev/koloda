import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import type { ComponentProps } from "react";
import { DragIcon } from "../../icons/drag-icon";
import { Button } from "../form/button";

type DragHandleProps = ComponentProps<typeof Button>;

export function DragHandle({ "aria-label": label, ...props }: DragHandleProps) {
  const { _ } = useLingui();

  return (
    <Button
      variants={{
        style: "ghost",
        size: "none",
        class: "h-10 px-1 rounded-md cursor-grab drag-focus-ring",
      }}
      aria-label={label ?? _(msg`drag-handle.label`)}
      aria-roledescription={_(msg`drag-handle.description`)}
      {...props}
    >
      <DragIcon className="size-5 min-w-5 text-level-3 rotate-90" strokeWidth={1.75} aria-hidden="true" />
    </Button>
  );
}
