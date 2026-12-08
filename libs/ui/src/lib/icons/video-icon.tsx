import { Icon } from "./icon";
import type { IconProps } from "./icon";

export function VideoIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="2.5" y="5" width="14" height="14" rx="3.5" />
      <path
        d="M16.5 10L20.4 7.66C21.07 7.26 21.5 7.4 21.5 8.18V15.82C21.5 16.6 21.07 16.74 20.4 16.34L16.5 14"
        strokeLinejoin="round"
      />
    </Icon>
  );
}
