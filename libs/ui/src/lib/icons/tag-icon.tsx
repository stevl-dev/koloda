import { Icon } from "./icon";
import type { IconProps } from "./icon";

export function TagIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path
        d="M3 11.17V5C3 3.89543 3.89543 3 5 3H11.17C11.7004 3 12.2091 3.21071 12.5842 3.58579L20.5858 11.5858C21.3668 12.3668 21.3668 13.6332 20.5858 14.4142L14.4142 20.5858C13.6332 21.3668 12.3668 21.3668 11.5858 20.5858L3.58579 12.5842C3.21071 12.2091 3 11.7004 3 11.17Z"
        strokeLinejoin="round"
      />
      <path d="M7.5 7.5H7.509" strokeLinecap="round" strokeLinejoin="round" />
    </Icon>
  );
}
