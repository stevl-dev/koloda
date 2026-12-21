import { ERROR_MESSAGES, formatAppError } from "@koloda/app";
import { optimizerQueriesAtom, queryKeys, useNumberFormatter, useWriteMutation } from "@koloda/core-react";
import type { OptimizationProgress, OptimizerQueries } from "@koloda/core-react";
import type { Algorithm, AlgorithmFitScores, AlgorithmOptimization } from "@koloda/srs";
import { msg, plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQueryClient } from "@tanstack/react-query";
import { useRescheduleOption } from "@koloda/srs-react/algorithms";
import { useAtomValue } from "jotai";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppColors } from "../colors";
import { SettingsLinkRow, SettingsSection, SettingsSwitchRow } from "./settings-section";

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
  const insets = useSafeAreaInsets();
  const { mutate, isPending } = useWriteMutation(optimizer.applyOptimizationMutation(), ["algorithms", "cards"]);
  const [state, setState] = useState<OptimizationState>({ phase: "running", progress: null });
  const [isRescheduling, setIsRescheduling] = useRescheduleOption(
    state.phase === "done" && state.result.status === "improved",
  );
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
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 16 + insets.bottom }]}>
      {state.phase === "running" && <OptimizationRunning progress={state.progress} />}
      {state.phase === "done" && <OptimizationResult result={state.result} />}
      {state.phase === "done" && state.result.status === "improved" && (
        <SettingsSection>
          <SettingsSwitchRow
            label={_(msg`mobile.presets.reschedule`)}
            value={isRescheduling}
            onChange={setIsRescheduling}
          />
        </SettingsSection>
      )}
      {state.phase === "failed" && (
        <Text accessibilityRole="alert" style={[styles.text, { color: colors.danger }]}>
          {formatAppError(state.error, _, ERROR_MESSAGES["algorithms.optimizer.failed"]).message}
        </Text>
      )}
      <SettingsSection>
        {state.phase === "running" && (
          <SettingsLinkRow
            label={_(msg`mobile.presets.optimize.cancel`)}
            isAction
            onPress={() => {
              stop();
              onDone();
            }}
          />
        )}
        {state.phase === "failed" && [
          <SettingsLinkRow key="retry" label={_(msg`mobile.presets.optimize.retry`)} isAction onPress={start} />,
          <SettingsLinkRow key="close" label={_(msg`mobile.presets.optimize.close`)} isAction onPress={onDone} />,
        ]}
        {state.phase === "done" &&
          state.result.status === "improved" && [
            <SettingsLinkRow
              key="apply"
              label={_(msg`mobile.presets.optimize.apply`)}
              isAction
              isDisabled={isPending}
              onPress={() => {
                if (state.result.status === "improved") apply(state.result);
              }}
            />,
            <SettingsLinkRow
              key="discard"
              label={_(msg`mobile.presets.optimize.discard`)}
              isAction
              isDestructive
              isDisabled={isPending}
              onPress={onDone}
            />,
          ]}
        {state.phase === "done" && state.result.status !== "improved" && (
          <SettingsLinkRow label={_(msg`mobile.presets.optimize.close`)} isAction onPress={onDone} />
        )}
      </SettingsSection>
    </ScrollView>
  );
}

type OptimizationRunningProps = { progress: OptimizationProgress | null };

function OptimizationRunning({ progress }: OptimizationRunningProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const percentage = progress && progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0;

  return (
    <SettingsSection>
      <View style={styles.block}>
        <Text style={[styles.text, { color: colors.text }]}>{_(msg`mobile.presets.optimize.running`)}</Text>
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
    </SettingsSection>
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
      return (
        <SettingsSection>
          <View style={styles.block}>
            <Text style={[styles.text, { color: colors.text }]}>{_(msg`mobile.presets.optimize.not-enough-data`)}</Text>
          </View>
        </SettingsSection>
      );
    case "noImprovement":
    case "improved": {
      const { reviewCount } = result;
      return (
        <>
          <SettingsSection
            footer={
              <Text style={[styles.footer, { color: colors.muted }]}>
                {_(msg`${plural(reviewCount, { other: "mobile.presets.optimize.review-count" })}`)}
              </Text>
            }
          >
            <View style={styles.block}>
              <Text style={[styles.text, { color: colors.text }]}>
                {result.status === "improved"
                  ? _(msg`mobile.presets.optimize.improved`)
                  : _(msg`mobile.presets.optimize.no-improvement`)}
              </Text>
            </View>
          </SettingsSection>
          <FitScores current={result.current} optimized={result.optimized} />
        </>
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
    <SettingsSection title={_(msg`mobile.presets.optimize.scores.caption`)}>
      <View style={[styles.scoreRow, styles.scoreHead]}>
        <Text style={styles.scoreLabel} />
        <Text style={[styles.score, styles.scoreHeading, muted]}>
          {_(msg`mobile.presets.optimize.scores.log-loss`)}
        </Text>
        <Text style={[styles.score, styles.scoreHeading, muted]}>{_(msg`mobile.presets.optimize.scores.rmse`)}</Text>
      </View>
      {rows.map(({ label, scores }) => (
        <View key={label} style={styles.scoreRow} accessible>
          <Text style={[styles.scoreLabel, { color: colors.text }]}>{label}</Text>
          <Text style={[styles.score, { color: colors.text }]}>{formatNumber(scores.logLoss, 4)}</Text>
          <Text style={[styles.score, { color: colors.text }]}>{formatNumber(scores.rmse, 4)}</Text>
        </View>
      ))}
    </SettingsSection>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 24 },
  block: { paddingHorizontal: 16, paddingVertical: 12, gap: 12 },
  text: { fontSize: 17 },
  footer: { fontSize: 13 },
  progress: { flexDirection: "row", alignItems: "center", gap: 8 },
  track: { flex: 1, height: 4, borderRadius: 2, overflow: "hidden" },
  fill: { height: "100%" },
  percentage: { minWidth: 40, textAlign: "right", fontVariant: ["tabular-nums"] },
  scoreRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 16 },
  scoreHead: { minHeight: 32 },
  scoreLabel: { flex: 1, fontSize: 17 },
  scoreHeading: { fontSize: 13 },
  score: { flex: 1, textAlign: "right", fontSize: 17, fontVariant: ["tabular-nums"] },
});
