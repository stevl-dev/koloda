import {
  BrainIcon,
  Button,
  CardsIcon,
  ChevronRightIcon,
  DecksIcon,
  ErrorIcon,
  HomeIcon,
  LookupIcon,
  SettingsIcon,
  StatisticsIcon,
  TextSwap,
  ToolIcon,
} from "@koloda/ui";
import type { IconComponent } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { Fragment, useState } from "react";
import type { ReactNode } from "react";
import { tv } from "tailwind-variants";
import { AIChatElapsedTimeDisplay, useElapsedSeconds } from "./ai-chat-elapsed-time";
import { reasoningLabel, toolCallDetails, toolCallLabel, toolCallSummaries } from "./ai-tool-activity-text";
import type { AIToolCallRecord } from "./ai-tool-activity-text";

/**
 * No conversation store and no tool execution. `@koloda/assistant-react` owns those.
 */

const toolActivityHeadline = tv({
  base: "flex flex-row items-center gap-2",
  variants: {
    isError: { true: "fg-error" },
  },
  defaultVariants: { isError: false },
});

const activityLabel = tv({
  base: "font-medium",
  variants: {
    isRunning: { true: "animate-shimmer-text--fg-level-4/fg-level-1" },
  },
  defaultVariants: { isRunning: false },
});

const activityIcon = tv({
  base: "col-start-1 row-start-1 size-6 min-w-6",
  variants: {
    isRunning: { true: "fg-level-4" },
  },
  defaultVariants: { isRunning: false },
});

const activityIconHighlightClass = "col-start-1 row-start-1 size-6 min-w-6 fg-level-1 animate-shimmer-icon";

const toolActivityTriggerClass = [
  "group/tool justify-start px-1 -mx-1 whitespace-normal font-normal animate-colors",
  "hover:bg-transparent data-pressed:bg-transparent data-pressed:shadow-none",
  "fg-level-3 hover:fg-level-2 data-pressed:fg-level-2",
];

// WHY: the fold sits in the chat flow, so an uncapped JSON dump would shove the
// answer down. Reasoning prose is uncapped; this scroller is not.
// The border frames only the disclosed payload; the trigger row stays a ghost fold.
const toolActivityPayloadClass = [
  "max-h-96 mt-1 p-3 overflow-y-auto overscroll-y-contain",
  "rounded-lg border-2 border-main bg-level-1",
].join(" ");

type AIReasoningRecord = {
  kind: "reasoning";
  id: string;
  text: string;
  status: "running" | "done";
  startedAt?: Date;
  elapsedSeconds?: number | null;
};

type AIActivityRecord = AIToolCallRecord | AIReasoningRecord;

function isReasoningRecord(entry: AIActivityRecord): entry is AIReasoningRecord {
  return "kind" in entry && entry.kind === "reasoning";
}

export type AIToolActivityProps = {
  calls: readonly AIActivityRecord[];
  renderText?: (text: string) => ReactNode;
  /** A control the caller shows beside a tool call's row, such as Undo; null for none. */
  renderCallAction?: (call: AIToolCallRecord) => ReactNode;
};

export function AIToolActivity({ calls, renderText, renderCallAction }: AIToolActivityProps) {
  const { _ } = useLingui();
  if (calls.length === 0) return null;

  return (
    <ul className="flex flex-col gap-1 px-3" aria-label={_(msg`ai.chat.tool-activity.label`)}>
      {calls.map((call) =>
        isReasoningRecord(call) ? (
          <ReasoningActivityRow key={call.id} item={call} renderText={renderText} />
        ) : (
          <ToolActivityRow key={call.id} call={call} action={renderCallAction?.(call)} />
        ),
      )}
    </ul>
  );
}

type ReasoningActivityRowProps = { item: AIReasoningRecord; renderText?: (text: string) => ReactNode };

type ActivityStatusIconProps = { icon: IconComponent; isRunning: boolean; runningLabel: string };

// WHY: the label sweep is background-clip text, which never paints the SVG.
// `animate-shimmer` on the headline is a no-repeat mask that slides off the icon
// and the label for most of each cycle, so running rows shimmer the icon and label
// instead. The highlight is a second icon; the base stroke stays put under the band.
function ActivityStatusIcon({ icon: Icon, isRunning, runningLabel }: ActivityStatusIconProps) {
  return (
    <span className="inline-grid size-6 min-w-6">
      <Icon
        className={activityIcon({ isRunning })}
        strokeWidth={1.75}
        aria-hidden={isRunning ? undefined : true}
        aria-label={isRunning ? runningLabel : undefined}
      />
      {isRunning ? <Icon className={activityIconHighlightClass} strokeWidth={1.75} aria-hidden="true" /> : null}
    </span>
  );
}

function ReasoningActivityRow({ item, renderText }: ReasoningActivityRowProps) {
  const { _ } = useLingui();
  // WHY: thinking starts collapsed like tool payloads, including while tokens
  // arrive. The user opens the fold to read the markdown.
  const [isOpen, setIsOpen] = useState(false);
  const isRunning = item.status === "running";
  const displayName = reasoningLabel(isRunning, _);

  return (
    <li className="fg-level-4">
      <Button
        variants={{ style: "ghost", class: toolActivityTriggerClass }}
        aria-expanded={isOpen}
        onPress={() => setIsOpen(!isOpen)}
      >
        <span className={toolActivityHeadline()}>
          <ActivityStatusIcon
            icon={BrainIcon}
            isRunning={isRunning}
            runningLabel={_(msg`ai.chat.tool-activity.running`)}
          />
          <span className="flex flex-row items-center gap-1">
            <TextSwap value={displayName} className={activityLabel({ isRunning })} />
            <ActivityElapsed isRunning={isRunning} startedAt={item.startedAt} elapsedSeconds={item.elapsedSeconds} />
          </span>
          <FoldChevron />
        </span>
      </Button>
      {isOpen && item.text ? (
        renderText ? (
          <div className="py-3">{renderText(item.text)}</div>
        ) : (
          <p className="py-3 whitespace-pre-wrap leading-6 fg-level-3">{item.text}</p>
        )
      ) : null}
    </li>
  );
}

type ToolActivityRowProps = { call: AIToolCallRecord; action?: ReactNode };

function ToolActivityRow({ call, action }: ToolActivityRowProps) {
  const { _ } = useLingui();
  // WHY: tool payloads stay collapsed until the user opens them, including
  // while the call is running.
  const [isOpen, setIsOpen] = useState(false);
  const displayName = toolCallLabel(call.name, _);
  const summaries = toolCallSummaries(call, _);

  return (
    <li className="fg-level-4">
      <Button
        variants={{ style: "ghost", class: toolActivityTriggerClass }}
        aria-expanded={isOpen}
        onPress={() => setIsOpen(!isOpen)}
      >
        <span className={toolActivityHeadline()}>
          <ToolCallStatusIcon name={call.name} status={call.status} />
          <span className="flex flex-row items-center gap-1">
            <span className={activityLabel({ isRunning: call.status === "running" })}>{displayName}</span>
            {summaries.map((summary) => (
              <Fragment key={summary}>
                <ActivityDot />
                <span>{summary}</span>
              </Fragment>
            ))}
            <ActivityElapsed
              isRunning={call.status === "running"}
              startedAt={call.startedAt}
              elapsedSeconds={call.elapsedSeconds}
            />
          </span>
          <FoldChevron />
        </span>
      </Button>
      {action}
      {isOpen ? (
        <div className={toolActivityPayloadClass}>
          <div className="flex flex-col gap-2">
            {toolCallDetails(call, _).map((detail) => (
              <ToolPayloadBlock key={detail.label} label={detail.label} text={detail.text} />
            ))}
          </div>
        </div>
      ) : null}
    </li>
  );
}

function FoldChevron() {
  return (
    <ChevronRightIcon
      className="size-5 min-w-5 group-aria-expanded/tool:rotate-90 motion:transition-transform duration-250 ease-in-out"
      strokeWidth={2}
      aria-hidden="true"
    />
  );
}

function ActivityDot() {
  return <span aria-hidden="true">·</span>;
}

type ActivityElapsedProps = {
  isRunning: boolean;
  startedAt?: Date;
  elapsedSeconds?: number | null;
};

const minVisibleElapsedSeconds = 1;

function ActivityElapsed({ isRunning, startedAt, elapsedSeconds }: ActivityElapsedProps) {
  // WHY: sub-second rows would read "0 s". The clock is only useful once a
  // second has actually passed. The message-level timer still shows 0 s.
  const liveSeconds = useElapsedSeconds(startedAt, isRunning && typeof elapsedSeconds !== "number");
  const seconds = typeof elapsedSeconds === "number" ? elapsedSeconds : liveSeconds;
  if (seconds == null || seconds < minVisibleElapsedSeconds) return null;

  return (
    <>
      <ActivityDot />
      <AIChatElapsedTimeDisplay seconds={seconds} />
    </>
  );
}

type ToolCallStatusIconProps = {
  name: string;
  status: AIToolCallRecord["status"];
};

function ToolCallStatusIcon({ name, status }: ToolCallStatusIconProps) {
  const { _ } = useLingui();

  if (status === "error") {
    return (
      <ErrorIcon className="size-6 min-w-6" strokeWidth={1.75} aria-label={_(msg`ai.chat.tool-activity.failed`)} />
    );
  }

  return (
    <ActivityStatusIcon
      icon={toolCallIcon(name)}
      isRunning={status === "running"}
      runningLabel={_(msg`ai.chat.tool-activity.running`)}
    />
  );
}

function toolCallIcon(name: string): IconComponent {
  if (
    name === "list_decks" ||
    name === "list_templates" ||
    name === "list_algorithms" ||
    name === "get_deck" ||
    name === "get_template" ||
    name === "read_help_topic" ||
    name === "get_app_info"
  ) {
    return LookupIcon;
  }
  if (name === "add_deck") return DecksIcon;
  if (name === "get_settings" || name === "change_settings") return SettingsIcon;
  if (name === "get_lessons_today") return HomeIcon;
  if (name === "get_statistics") return StatisticsIcon;
  if (name === "get_deck_cards" || name === "propose_cards") return CardsIcon;
  // WHY: unknown protocol ids still render; they keep the generic tool glyph.
  return ToolIcon;
}

type ToolPayloadBlockProps = {
  label: string;
  text: string;
};

function ToolPayloadBlock({ label, text }: ToolPayloadBlockProps) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="font-mono">{label}</span>
      <pre className="whitespace-pre-wrap break-all">{text}</pre>
    </div>
  );
}
