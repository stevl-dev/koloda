import { ASSISTANT_TOOL_SPECS } from "@koloda/ai";
import {
  reasoningLabel,
  toolCallDetails,
  toolCallLabel,
  toolCallSummaries,
  useElapsedSeconds,
} from "@koloda/ai-react/activity";
import { isReasoningActivity } from "@koloda/assistant-react/engine";
import type { RunActivity, RunToolCall } from "@koloda/assistant-react/engine";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useState } from "react";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { CardMarkdown } from "../cards/card-markdown";
import { useAppColors } from "../colors";
import { SettingsChangeUndo } from "./settings-change-undo";

export type RunActivityListProps = {
  runId: string;
  activity: readonly RunActivity[];
};

export function RunActivityList({ runId, activity }: RunActivityListProps) {
  const { _ } = useLingui();
  if (activity.length === 0) return null;

  return (
    <View accessibilityLabel={_(msg`mobile.assistant.activity`)} style={styles.list}>
      {activity.map((entry) =>
        isReasoningActivity(entry) ? (
          <ActivityRow
            key={entry.id}
            label={reasoningLabel(entry.status === "running", _)}
            summaries={[]}
            isRunning={entry.status === "running"}
            isFailed={false}
            startedAt={entry.startedAt}
            elapsedSeconds={entry.elapsedSeconds}
          >
            {entry.text !== "" && <CardMarkdown text={entry.text} shouldShowAttachments={false} />}
          </ActivityRow>
        ) : (
          <View key={entry.id}>
            <ToolCallRow call={entry} />
            {entry.name === ASSISTANT_TOOL_SPECS.change_settings.name && (
              <SettingsChangeUndo runId={runId} call={entry} />
            )}
          </View>
        ),
      )}
    </View>
  );
}

type ToolCallRowProps = {
  call: RunToolCall;
};

function ToolCallRow({ call }: ToolCallRowProps) {
  const { _ } = useLingui();
  const colors = useAppColors();

  return (
    <ActivityRow
      label={toolCallLabel(call.name, _)}
      summaries={toolCallSummaries(call, _)}
      isRunning={call.status === "running"}
      isFailed={call.status === "error"}
      startedAt={call.startedAt}
      elapsedSeconds={call.elapsedSeconds}
    >
      {toolCallDetails(call, _).map((detail) => (
        <View key={detail.label} style={styles.detail}>
          <Text style={[styles.detailLabel, { color: colors.muted }]}>{detail.label}</Text>
          <Text selectable style={[styles.payload, { color: colors.text, backgroundColor: colors.codeBackground }]}>
            {detail.text}
          </Text>
        </View>
      ))}
    </ActivityRow>
  );
}

type ActivityRowProps = {
  label: string;
  summaries: string[];
  isRunning: boolean;
  isFailed: boolean;
  startedAt: Date | undefined;
  elapsedSeconds: number | null | undefined;
  children: ReactNode;
};

const MIN_VISIBLE_ELAPSED_SECONDS = 1;

function ActivityRow({ label, summaries, isRunning, isFailed, startedAt, elapsedSeconds, children }: ActivityRowProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  // WHY: a row stays collapsed until the user opens it, also while it runs (ASSISTANT-TOOL-ACTIVITY.md §Visibility).
  const [isOpen, setIsOpen] = useState(false);
  const liveSeconds = useElapsedSeconds(startedAt, isRunning && typeof elapsedSeconds !== "number");
  const seconds = typeof elapsedSeconds === "number" ? elapsedSeconds : liveSeconds;
  // WHY: a sub-second row would read "0 s"; the run's own status still shows it.
  const elapsed =
    seconds != null && seconds >= MIN_VISIBLE_ELAPSED_SECONDS
      ? _(msg`mobile.assistant.activity.elapsed ${seconds}`)
      : null;
  const headline = [label, ...summaries, ...(elapsed ? [elapsed] : [])].join(" · ");

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen, busy: isRunning }}
        onPress={() => setIsOpen(!isOpen)}
        style={styles.row}
      >
        {isRunning && (
          <ActivityIndicator
            accessibilityLabel={_(msg`mobile.assistant.activity.running`)}
            size="small"
            color={colors.muted}
          />
        )}
        <Text style={[styles.headline, { color: isFailed ? colors.danger : colors.muted }]}>{headline}</Text>
      </Pressable>
      {isOpen && <View style={styles.body}>{children}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 2 },
  // WHY: the row stays tall enough to tap.
  row: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 },
  headline: { flexShrink: 1, fontSize: 14 },
  body: { gap: 8, paddingBottom: 8 },
  detail: { gap: 2 },
  detailLabel: { fontSize: 12 },
  payload: { fontFamily: "monospace", fontSize: 12, padding: 8, borderRadius: 6 },
});
