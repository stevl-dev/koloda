import { queriesAtom } from "@koloda/core-react";
import { DEFAULT_TEMPLATE } from "@koloda/srs";
import type { Template, UpdateTemplateValues } from "@koloda/srs";
import { withForm } from "@koloda/ui";
import { msg, plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useStore } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useMemo } from "react";

/** Says how many cards saving the locked template's layouts would create (TEMPLATES.md §Locking). */
export const TemplateNewCards = withForm({
  defaultValues: DEFAULT_TEMPLATE as UpdateTemplateValues,
  props: { id: "" as Template["id"] },
  render: function Render({ form, id }) {
    const { _ } = useLingui();
    const { countNewCardsQuery } = useAtomValue(queriesAtom);
    const layoutsValue = useStore(form.store, (state) => state.values.content.layouts);
    // WHY: titles do not change which cards a save creates, so renaming a layout does not count again.
    const layoutsKey = JSON.stringify(layoutsValue.map(({ id, items }) => ({ id, items })));
    const layouts = useMemo(
      () =>
        (JSON.parse(layoutsKey) as Omit<(typeof layoutsValue)[number], "title">[]).map((layout) => ({
          ...layout,
          title: "",
        })),
      [layoutsKey],
    );
    const { data: count } = useQuery(countNewCardsQuery({ id, layouts }));

    if (!count) return null;

    return (
      <p className="text-level-2" role="status">
        {_(msg`${plural(count, { other: "template.layout.new-cards" })}`)}
      </p>
    );
  },
});
