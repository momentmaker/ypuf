import type { DraftExpense, DraftList, DraftProperty } from '../shared/records.ts';
import { t } from '../shared/translate.ts';

/** What the person ticked or unticked, by draft id. Everything else keeps its starting state. */
export type Choices = ReadonlyMap<string, boolean>;

export interface Selection {
  /** The new properties to add. */
  properties: Set<string>;
  expenses: Set<string>;
}

const isNew = (property: DraftProperty) => property.propertyId === null;

/** An expense can only go into the books with its property. */
export function canAdd(expense: DraftExpense, properties: Set<string>): boolean {
  const { property, propertyId, propertyDraftId } = expense;
  return (
    property === null || propertyId !== null || (propertyDraftId !== null && properties.has(propertyDraftId))
  );
}

export function select({ properties, expenses, room }: DraftList, choices: Choices): Selection {
  const added = new Set(
    properties
      .filter(isNew)
      .filter(({ id }, i) => choices.get(id) ?? (room === null || i < room))
      .map(({ id }) => id),
  );
  return {
    properties: added,
    expenses: new Set(
      expenses
        .filter((expense) => canAdd(expense, added))
        .filter(({ id, duplicateOf }) => choices.get(id) ?? duplicateOf === null)
        .map(({ id }) => id),
    ),
  };
}

/** A draft of a property already in ypuf adds nothing. It goes along so that its expenses keep their place. */
export function toAdd(drafts: DraftList, { properties, expenses }: Selection): string[] {
  const known = drafts.properties.filter((property) => !isNew(property)).map(({ id }) => id);
  return [...known, ...properties, ...expenses];
}

/** What would be thrown away. */
export function leftovers(drafts: DraftList, { properties, expenses }: Selection): string[] {
  const stillNeeded = new Set(
    drafts.expenses.filter(({ id }) => expenses.has(id)).map(({ propertyDraftId }) => propertyDraftId),
  );
  return [
    ...drafts.properties.filter(({ id }) => !properties.has(id) && !stillNeeded.has(id)),
    ...drafts.expenses.filter(({ id }) => !expenses.has(id)),
  ].map(({ id }) => id);
}

export interface DraftGroup {
  key: string;
  /** Lost is for expenses whose drafted property was thrown away. */
  kind: 'new' | 'known' | 'lost' | 'shared';
  name: string;
  property: DraftProperty | null;
  expenses: DraftExpense[];
}

const ORDER: DraftGroup['kind'][] = ['new', 'known', 'lost', 'shared'];

function groupOf(expense: DraftExpense): Pick<DraftGroup, 'key' | 'kind'> {
  const { property, propertyId, propertyDraftId } = expense;
  if (property === null) return { key: 'shared', kind: 'shared' };
  if (propertyId) return { key: propertyId, kind: 'known' };
  if (propertyDraftId) return { key: propertyDraftId, kind: 'new' };
  return { key: `lost ${property}`, kind: 'lost' };
}

export function groupDrafts(
  { properties, expenses }: DraftList,
  nameOf: (propertyId: string) => string | undefined,
): DraftGroup[] {
  const groups = new Map<string, DraftGroup>();
  for (const property of properties) {
    const { id, propertyId, nickname, street } = property;
    const name = (propertyId && nameOf(propertyId)) || nickname || street;
    const kind = isNew(property) ? 'new' : 'known';
    groups.set(propertyId ?? id, { key: propertyId ?? id, kind, name, property, expenses: [] });
  }
  for (const expense of expenses) {
    const { key, kind } = groupOf(expense);
    const group = groups.get(key) ?? {
      key,
      kind,
      name: kind === 'shared' ? t`Shared by all` : (nameOf(key) ?? expense.property ?? ''),
      property: null,
      expenses: [],
    };
    group.expenses.push(expense);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      expenses: group.expenses.toSorted(
        (a, b) => Number(b.duplicateOf !== null) - Number(a.duplicateOf !== null),
      ),
    }))
    .toSorted((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}
