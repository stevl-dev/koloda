import { queriesAtom } from "@koloda/core-react";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";

export function LessonIntroLater() {
  const { _ } = useLingui();

  return (
    <div className="flex flex-col gap-2 max-w-md text-center">
      <div className="text-xl font-semibold">{_(msg`lesson.intro.later.title`)}</div>
      <p>{_(msg`lesson.intro.later.message`)}</p>
    </div>
  );
}

export function LessonIntroFinish() {
  const { _ } = useLingui();
  const { getDecksQuery } = useAtomValue(queriesAtom);
  const { data: decks } = useQuery(getDecksQuery());

  return (
    <div className="flex flex-col gap-2 max-w-md text-center">
      <div className="text-xl font-semibold">{_(msg`lesson.intro.finish.method`)}</div>
      {decks && (
        <p>
          {decks.length ? _(msg`lesson.intro.finish.next-study-deck`) : _(msg`lesson.intro.finish.next-create-deck`)}
        </p>
      )}
    </div>
  );
}
