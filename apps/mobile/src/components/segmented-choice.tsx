import { Toggle } from "../parts/toggle";

export type SegmentedChoiceProps = {
  label: string;
  choices: readonly { value: string; label: string }[];
  value: string;
  isDisabled?: boolean;
  onChange: (value: string) => void;
};

export function SegmentedChoice(props: SegmentedChoiceProps) {
  return <Toggle {...props} />;
}
