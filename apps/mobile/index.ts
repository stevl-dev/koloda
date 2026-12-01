// INVARIANT: plural rules are in place before any module formats a message, the background task's included.
import "./src/plural-rules";
// INVARIANT: the background sync task is defined before the router loads, so a background run finds it.
import "./src/host/background-sync";
import "expo-router/entry";
