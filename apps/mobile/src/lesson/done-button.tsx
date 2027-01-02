import { Button } from "react-native";

export type DoneButtonProps = {
  label: string;
  onPress: () => void;
};

export function DoneButton({ label, onPress }: DoneButtonProps) {
  return <Button title={label} onPress={onPress} />;
}
