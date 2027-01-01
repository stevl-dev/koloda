import { Icon } from "./icon";
import type { IconProps } from "./icon";

export function PauseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 5V19M16 5V19" strokeLinecap="round" strokeLinejoin="round" />
    </Icon>
  );
}
