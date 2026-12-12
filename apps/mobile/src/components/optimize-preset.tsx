import { ERROR_MESSAGES, formatAppError } from "@koloda/app";
import { optimizerQueriesAtom, queryKeys, useNumberFormatter, useWriteMutation } from "@koloda/core-react";
import type { OptimizationProgress, OptimizerQueries } from "@koloda/core-react";
import type { Algorithm, AlgorithmFitScores, AlgorithmOptimization } from "@koloda/srs";
import { msg, plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useAppColors } from "../colors";
import { ActionButton } from "./action-button";
import { LabeledSwitch } from "./labeled-switch";

type ImprovedOptimization = Extract<AlgorithmOptimization, { status: "improved" }>;

type OptimizationState =
  | { phase: "running"; progress: OptimizationProgress | null }
  | { phase: "done"; result: AlgorithmOptimization }
  | { phase: "failed"; error: unknown };

export type OptimizePresetProps = {
  algorithmId: Algorithm["id"];
  onDone: () => void;
};

// The optimization of one preset (`docs/specs/ALGORITHMS.md` §Optimization): it starts when the screen opens.
export function OptimizePreset(props: OptimizePresetProps) {
  const optimizer = useAtomValue(optimizerQueriesAtom);
  if (!optimizer) return null;
  return <OptimizePresetRun optimizer={optimizer} {...props} />;
}

type OptimizePresetRunProps = OptimizePresetProps & { optimizer: OptimizerQueries };

function OptimizePresetRun({ algorithmId, onDone, optimizer }: OptimizePresetRunProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const queryClient = useQueryClient();
  const { mutate, isPending } = useWriteMutation(optimizer.applyOptimizationMutation(), ["algorithms", "cards"]);
  const [state, setState] = useState<OptimizationState>({ phase: "running", progress: null });
  // INVARIANT: on each time the screen opens; the choice is not remembered (ALGORITHMS.md §Optimization).
  const [isRescheduling, setIsRescheduling] = useState(true);
  const runRef = useRef<AbortController | null>(null);

  const stop = () => {
    runRef.current?.abort();
    runRef.current = null;
  };

  const start = useCallback(() => {
    runRef.current?.abort();
    const run = new AbortController();
    runRef.current = run;
    setState({ phase: "running", progress: null });
    // WHY: a stopped run still resolves (as cancelled); only the current run may update the screen.
    optimizer
      .optimizeAlgorithm({
        id: algorithmId,
        signal: run.signal,
        onProgress: (progress) => {
          if (runRef.current === run) setState({ phase: "running", progress });
        },
      })
      .then((result) => {
        if (runRef.current === run) setState({ phase: "done", result });
      })
      .catch((error: unknown) => {
        if (runRef.current === run) setState({ phase: "failed", error });
      });
  }, [algorithmId, optimizer]);

  // INVARIANT: leaving the screen, by Cancel or by going back, cancels a running optimization.
  useEffect(() => {
    start();
    return () => {
      runRef.current?.abort();
      runRef.current = null;
    };
  }, [start]);

  const apply = ({ basedOn, weights }: ImprovedOptimization) => {
    mutate(
      { id: algorithmId, basedOn, weights, reschedule: isRescheduling },
      {
        onSuccess: (returning) => {
          queryClient.setQueryData(queryKeys.algorithms.detail(algorithmId), returning);
          onDone();
        },
        onError: (error) => setState({ phase: "failed", error }),
      },
    );
  };

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        {state.phase === "running" && <OptimizationRunning progress={state.progress} />}
        {state.phase === "done" && <OptimizationResult result={state.result} />}
        {state.phase === "done" && state.result.status === "improved" && (
          <LabeledSwitch
            text={_(msg`mobile.presets.reschedule`)}
            accessibilityLabel={_(msg`mobile.presets.reschedule`)}
            value={isRescheduling}
            onChange={setIsRescheduling}
          />
        )}
        {state.phase === "failed" && (
          <Text accessibilityRole="alert" style={{ color: colors.danger }}>
            {formatAppError(state.error, _, ERROR_MESSAGES["algorithms.optimizer.failed"]).message}
          </Text>
        )}
      </ScrollView>
      <View style={styles.actions}>
        {state.phase === "running" && (
          <ActionButton
            label={_(msg`mobile.presets.optimize.cancel`)}
            onPress={() => {
              stop();
              onDone();
            }}
          />
        )}
        {state.phase === "failed" && (
          <>
            <ActionButton label={_(msg`mobile.presets.optimize.close`)} onPress={onDone} />
            <ActionButton label={_(msg`mobile.presets.optimize.retry`)} onPress={start} />
          </>
        )}
        {state.phase === "done" && state.result.status === "improved" && (
          <>
            <ActionButton label={_(msg`mobile.presets.optimize.discard`)} isDisabled={isPending} onPress={onDone} />
            <ActionButton
              label={_(msg`mobile.presets.optimize.apply`)}
              isDisabled={isPending}
              onPress={() => {
                if (state.result.status === "improved") apply(state.result);
              }}
            />
          </>
        )}
        {state.phase === "done" && state.result.status !== "improved" && (
          <ActionButton label={_(msg`mobile.presets.optimize.close`)} onPress={onDone} />
        )}
      </View>
    </View>
  );
}

type OptimizationRunningProps = { progress: OptimizationProgress | null };

function OptimizationRunning({ progress }: OptimizationRunningProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const percentage = progress && progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0;

  return (
    <View style={styles.section}>
      <Text style={{ color: colors.text }}>{_(msg`mobile.presets.optimize.running`)}</Text>
      <View style={styles.progress}>
        <View
          style={[styles.track, { backgroundColor: colors.border }]}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={_(msg`mobile.presets.optimize.running`)}
          accessibilityValue={{ min: 0, max: 100, now: percentage }}
        >
          <View style={[styles.fill, { width: `${percentage}%`, backgroundColor: colors.link }]} />
        </View>
        <Text style={[styles.percentage, { color: colors.muted }]}>{`${percentage}%`}</Text>
      </View>
    </View>
  );
}

type OptimizationResultProps = { result: AlgorithmOptimization };

function OptimizationResult({ result }: OptimizationResultProps) {
  const { _ } = useLingui();
  const colors = useAppColors();

  switch (result.status) {
    // WHY: never shown — a run is cancelled only when the screen closes or a retry replaces it, and both drop it.
    case "cancelled":
      return null;
    case "notEnoughData":
      return <Text style={{ color: colors.text }}>{_(msg`mobile.presets.optimize.not-enough-data`)}</Text>;
    case "noImprovement":
    case "improved": {
      const { reviewCount } = result;
      return (
        <View style={styles.section}>
          <Text style={{ color: colors.text }}>
            {result.status === "improved"
              ? _(msg`mobile.presets.optimize.improved`)
              : _(msg`mobile.presets.optimize.no-improvement`)}
          </Text>
          <Text style={{ color: colors.muted }}>
            {_(msg`${plural(reviewCount, { other: "mobile.presets.optimize.review-count" })}`)}
          </Text>
          <FitScores current={result.current} optimized={result.optimized} />
        </View>
      );
    }
  }
}

type FitScoresProps = { current: AlgorithmFitScores; optimized: AlgorithmFitScores };

function FitScores({ current, optimized }: FitScoresProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const formatNumber = useNumberFormatter();
  const rows = [
    { label: _(msg`mobile.presets.optimize.scores.current`), scores: current },
    { label: _(msg`mobile.presets.optimize.scores.found`), scores: optimized },
  ];
  const muted = { color: colors.muted };

  return (
    <View style={styles.scores}>
      <Text style={muted}>{_(msg`mobile.presets.optimize.scores.caption`)}</Text>
      <View style={styles.scoreRow}>
        <Text style={styles.scoreLabel} />
        <Text style={[styles.score, muted]}>{_(msg`mobile.presets.optimize.scores.log-loss`)}</Text>
        <Text style={[styles.score, muted]}>{_(msg`mobile.presets.optimize.scores.rmse`)}</Text>
      </View>
      {rows.map(({ label, scores }) => (
        <View key={label} style={styles.scoreRow} accessible>
          <Text style={[styles.scoreLabel, { color: colors.text }]}>{label}</Text>
          <Text style={[styles.score, { color: colors.text }]}>{formatNumber(scores.logLoss, 4)}</Text>
          <Text style={[styles.score, { color: colors.text }]}>{formatNumber(scores.rmse, 4)}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, gap: 16 },
  section: { gap: 12 },
  progress: { flexDirection: "row", alignItems: "center", gap: 8 },
  track: { flex: 1, height: 4, borderRadius: 2, overflow: "hidden" },
  fill: { height: "100%" },
  percentage: { minWidth: 40, textAlign: "right", fontVariant: ["tabular-nums"] },
  scores: { gap: 6 },
  scoreRow: { flexDirection: "row", gap: 8 },
  scoreLabel: { flex: 1 },
  score: { flex: 1, textAlign: "right", fontVariant: ["tabular-nums"] },
  actions: { flexDirection: "row", gap: 12, padding: 16 },
});
