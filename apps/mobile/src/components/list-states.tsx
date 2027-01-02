import { StyleSheet, Text } from "react-native";
import { useAppColors } from "../colors";

/** What a list shows before its first read ends. */
export function ListLoading() {
  return null;
}

export type ListFailedProps = {
  message: string;
  onRetry: () => void;
};

/** What a list shows in place of its rows when they could not be read. */
export function ListFailed({ message }: ListFailedProps) {
  const colors = useAppColors();
  return <Text style={[styles.message, { color: colors.danger }]}>{message}</Text>;
}

const styles = StyleSheet.create({
  message: { padding: 16 },
});
