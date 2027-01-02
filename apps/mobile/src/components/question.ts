import { Alert } from "react-native";

export type Question = {
  title: string;
  message?: string;
  cancelLabel: string;
  confirmLabel: string;
  onConfirm: () => void;
};

/** Asks before something is destroyed. */
export function useQuestion(): (question: Question) => void {
  return ask;
}

/** Tells the user one thing, with nothing to choose. */
export function useNotice(): (title: string) => void {
  return tell;
}

function ask({ title, message, cancelLabel, confirmLabel, onConfirm }: Question) {
  Alert.alert(
    title,
    message,
    [
      { text: cancelLabel, style: "cancel" },
      { text: confirmLabel, style: "destructive", onPress: onConfirm },
    ],
    { cancelable: true },
  );
}

function tell(title: string) {
  Alert.alert(title);
}
