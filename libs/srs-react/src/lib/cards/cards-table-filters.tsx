import type { Template } from "@koloda/srs";
import { Button, Checkbox, Dialog, FilterIcon } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { CARD_STATES } from "./card-rules";
import type { CardDueFilter, CardTagChoice } from "./card-rules";

const INITIAL_FILTERS = {
  state: [],
  dueAt: { isOverdue: false, isNotDue: false },
  isSuspended: [],
  templateIds: [],
  layoutIds: [],
  tags: [],
};

const SUSPENDED_CHOICES = [
  { value: true, t: msg`cards-table.filters.suspended.values.true` },
  { value: false, t: msg`cards-table.filters.suspended.values.false` },
];

export type CardsTableFilters = {
  state: number[];
  dueAt: CardDueFilter;
  isSuspended: boolean[];
  templateIds: Template["id"][];
  layoutIds: string[];
  tags: string[];
};

type FilterChoices = {
  templates?: Template[];
  layouts?: { id: string; label: string }[];
  tags?: CardTagChoice[];
};

// WHY: one template needs no filter; the dialog offers one only for several (CARDS-TABLE.md §Filters).
function isTemplateFilterShown(templates: Template[] | undefined): templates is Template[] {
  return !!templates && templates.length > 1;
}

/**
 * The filters with only the template, layout, and tag values the dialog still offers. A value whose choice went away,
 * as when its last cards are deleted or its tag removed, would keep hiding rows with nothing on screen saying so.
 */
export function keepOfferedFilters(filters: CardsTableFilters, { templates, layouts = [], tags = [] }: FilterChoices) {
  const templateIds = new Set(isTemplateFilterShown(templates) ? templates.map(({ id }) => id) : []);
  const layoutIds = new Set(layouts.map(({ id }) => id));
  const tagNames = new Set(tags.map(({ tag }) => tag));
  return {
    ...filters,
    templateIds: filters.templateIds.filter((id) => templateIds.has(id)),
    layoutIds: filters.layoutIds.filter((id) => layoutIds.has(id)),
    tags: filters.tags.filter((tag) => tagNames.has(tag)),
  };
}

type CardsTableFiltersProps = FilterChoices & {
  filters: CardsTableFilters;
  setFilters: (filters: CardsTableFilters | ((prev: CardsTableFilters) => CardsTableFilters)) => void;
};

export function CardsTableFilters({ filters, setFilters, templates, layouts = [], tags = [] }: CardsTableFiltersProps) {
  const { _ } = useLingui();
  const resetFilters = () => setFilters(INITIAL_FILTERS);
  const showTemplateFilter = isTemplateFilterShown(templates);

  return (
    <Dialog.Root>
      <Button variants={{ style: "bordered", size: "default" }}>
        <FilterIcon className="size-5 min-w-5" strokeWidth={1.75} aria-hidden="true" />
        <span>{_(msg`cards-table.filters.trigger`)}</span>
      </Button>
      <Dialog.Popover>
        <Dialog.Content variants={{ class: "gap-4 w-60" }}>
          {showTemplateFilter && (
            <div>
              <h3 className="text-level-1 leading-10 font-semibold tracking-wide">
                {_(msg`cards-table.filters.template`)}
              </h3>
              {templates.map((template) => (
                <Checkbox
                  isSelected={filters.templateIds.includes(template.id)}
                  onChange={(isSelected) =>
                    setFilters((prev) => ({
                      ...prev,
                      templateIds: isSelected
                        ? [...prev.templateIds, template.id]
                        : prev.templateIds.filter((id) => id !== template.id),
                    }))
                  }
                  key={template.id}
                >
                  <Checkbox.Indicator />
                  <Checkbox.Label>{template.title}</Checkbox.Label>
                </Checkbox>
              ))}
            </div>
          )}
          {layouts.length > 0 && (
            <div>
              <h3 className="text-level-1 leading-10 font-semibold tracking-wide">
                {_(msg`cards-table.filters.layout`)}
              </h3>
              {layouts.map((layout) => (
                <Checkbox
                  isSelected={filters.layoutIds.includes(layout.id)}
                  onChange={(isSelected) =>
                    setFilters((prev) => ({
                      ...prev,
                      layoutIds: isSelected
                        ? [...prev.layoutIds, layout.id]
                        : prev.layoutIds.filter((id) => id !== layout.id),
                    }))
                  }
                  key={layout.id}
                >
                  <Checkbox.Indicator />
                  <Checkbox.Label>{layout.label}</Checkbox.Label>
                </Checkbox>
              ))}
            </div>
          )}
          {tags.length > 0 && (
            <div>
              <h3 className="text-level-1 leading-10 font-semibold tracking-wide">
                {_(msg`cards-table.filters.tags`)}
              </h3>
              <div className="max-h-60 overflow-y-auto">
                {tags.map(({ tag, label, depth }) => (
                  <Checkbox
                    isSelected={filters.tags.includes(tag)}
                    onChange={(isSelected) =>
                      setFilters((prev) => ({
                        ...prev,
                        tags: isSelected ? [...prev.tags, tag] : prev.tags.filter((chosen) => chosen !== tag),
                      }))
                    }
                    aria-label={tag}
                    // WHY: the tree's indent is data, one step per `::` level.
                    style={{ paddingInlineStart: `${depth}rem` }}
                    key={tag}
                  >
                    <Checkbox.Indicator />
                    <Checkbox.Label>{label}</Checkbox.Label>
                  </Checkbox>
                ))}
              </div>
            </div>
          )}
          <div>
            <h3 className="text-level-1 leading-10 font-semibold tracking-wide">{_(msg`card.labels.state`)}</h3>
            {CARD_STATES.map((value, i) => (
              <Checkbox
                isSelected={filters.state.includes(i)}
                onChange={(isSelected) =>
                  setFilters((prev) => ({
                    ...prev,
                    state: isSelected ? [...prev.state, i] : prev.state.filter((s) => s !== i),
                  }))
                }
                key={value.t.id}
              >
                <Checkbox.Indicator />
                <Checkbox.Label>{_(value.t)}</Checkbox.Label>
              </Checkbox>
            ))}
          </div>
          <div>
            <h3 className="text-level-1 leading-10 font-semibold tracking-wide">{_(msg`card.labels.due-at`)}</h3>
            <Checkbox
              isSelected={filters.dueAt.isOverdue}
              onChange={(isSelected) =>
                setFilters((prev) => ({ ...prev, dueAt: { ...prev.dueAt, isOverdue: isSelected } }))
              }
            >
              <Checkbox.Indicator />
              <Checkbox.Label>{_(msg`cards-table.filters.due-at.values.true`)}</Checkbox.Label>
            </Checkbox>
            <Checkbox
              isSelected={filters.dueAt.isNotDue}
              onChange={(isSelected) =>
                setFilters((prev) => ({ ...prev, dueAt: { ...prev.dueAt, isNotDue: isSelected } }))
              }
            >
              <Checkbox.Indicator />
              <Checkbox.Label>{_(msg`cards-table.filters.due-at.values.false`)}</Checkbox.Label>
            </Checkbox>
          </div>
          <div>
            <h3 className="text-level-1 leading-10 font-semibold tracking-wide">
              {_(msg`cards-table.filters.suspended`)}
            </h3>
            {SUSPENDED_CHOICES.map(({ value, t }) => (
              <Checkbox
                isSelected={filters.isSuspended.includes(value)}
                onChange={(isSelected) =>
                  setFilters((prev) => ({
                    ...prev,
                    isSuspended: isSelected
                      ? [...prev.isSuspended, value]
                      : prev.isSuspended.filter((chosen) => chosen !== value),
                  }))
                }
                key={t.id}
              >
                <Checkbox.Indicator />
                <Checkbox.Label>{_(t)}</Checkbox.Label>
              </Checkbox>
            ))}
          </div>
          <Button variants={{ style: "primary" }} onPress={resetFilters}>
            {_(msg`cards-table.filters.reset`)}
          </Button>
        </Dialog.Content>
      </Dialog.Popover>
    </Dialog.Root>
  );
}
