import { Button } from "../parts/button";
import type { DoneButtonProps } from "./done-button";

export function DoneButton({ label, onPress }: DoneButtonProps) {
  return <Button label={label} kind="main" onPress={onPress} />;
}
