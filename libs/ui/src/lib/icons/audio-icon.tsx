import { Icon } from "./icon";
import type { IconProps } from "./icon";

export function AudioIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9 18.5V5.5L20 3.5V16.5" strokeLinejoin="round" />
      <circle cx="6.5" cy="18.5" r="2.5" />
      <circle cx="17.5" cy="16.5" r="2.5" />
      <path d="M9 9.5L20 7.5" />
    </Icon>
  );
}
