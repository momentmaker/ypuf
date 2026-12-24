import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { CATEGORIES } from '../../shared/categories.ts';
import { dayName, listOf, localDate, plural, recordWords, taxLineWords } from '../../shared/format.ts';
import { dollars, fromCents, toCents } from '../../shared/money.ts';
import type { Cluster, DraftExpense, DraftList, DraftProperty } from '../../shared/records.ts';
import { roleAllows } from '../../shared/roles.ts';
import { useAccount } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { houseOf, nameOf, useHomes } from '../properties.ts';
import { type DraftGroup, groupDrafts, leftovers, type Selection, select, toAdd } from '../selection.ts';
import { HouseOnLot } from '../street/Lot.tsx';
import { Confirm } from '../ui/Confirm.tsx';
import { Problem } from '../ui/Field.tsx';
import { LitWindow } from '../ui/Icon.tsx';
import { MoreRoom } from '../ui/MoreRoom.tsx';
import { Page } from '../ui/Shell.tsx';
import { Failed, NotFoundPage } from './Failed.tsx';

const TITLE = 'Found in your records';
const ROWS_AT_FIRST = 12;

interface Added {
  properties: number;
  expenses: number;
}

export function DraftsPage() {
  const { clusterId } = useParams();
  const cluster = useAccount().clusters.find(({ id }) => id === clusterId);
  if (!cluster) return <NotFoundPage />;
  if (roleAllows(cluster.role, 'manager')) return <Drafts key={cluster.id} cluster={cluster} />;
  return (
    <Page title={TITLE} back={{ to: '/', label: 'Home' }}>
      <p>These wait for someone who can add records to {cluster.name}. You can look around it, not add.</p>
    </Page>
  );
}

function Drafts({ cluster }: { cluster: Cluster }) {
  const { data: drafts, error, reload } = useRead('list_drafts', { clusterId: cluster.id });
  const [added, setAdded] = useState<Added | null>(null);
  if (!drafts) {
    return error ? <Failed error={error} onRetry={reload} /> : <Page title={TITLE}>{null}</Page>;
  }
  const records = [...drafts.properties, ...drafts.expenses];
  const agents = [...new Set(records.flatMap(({ agent }) => agent ?? []))];
  return (
    <Page title={TITLE} back={{ to: '/mailbox', label: 'Mailbox' }}>
      {added && (
        <p className="status" role="status">
          Added {recordWords(added)}.{' '}
          <Link to={added.properties > 0 ? '/' : '/expenses'} className="text-button">
            {added.properties > 0 ? 'See your street' : 'See your expenses'}
          </Link>
        </p>
      )}
      {records.length > 0 ? (
        <Review clusterId={cluster.id} drafts={drafts} agents={agents} onAdd={setAdded} />
      ) : (
        !added && <p className="nothing">Nothing is waiting to be checked.</p>
      )}
    </Page>
  );
}

interface ReviewProps {
  clusterId: string;
  drafts: DraftList;
  agents: string[];
  onAdd: (added: Added) => void;
}

function Review({ clusterId, drafts, agents, onAdd }: ReviewProps) {
  const { contactEmail } = useAccount();
  const { homes } = useHomes();
  const [choices, setChoices] = useState<ReadonlyMap<string, boolean>>(new Map());
  const homeOf = (id: string) => homes?.find((home) => home.id === id);
  const selection = select(drafts, choices);
  const groups = groupDrafts(drafts, (id) => {
    const home = homeOf(id);
    return home && nameOf(home);
  });
  const rest = leftovers(drafts, selection);
  const newHouses = groups.filter(({ kind }) => kind === 'new').length;
  const { room } = drafts;
  const isRoomGone = room !== null && selection.properties.size >= room;

  const choose = (ids: string[], isTicked: boolean) =>
    setChoices((now) => new Map([...now, ...ids.map((id) => [id, isTicked] as const)]));
  const add = useAction(async () => {
    onAdd(await op<Added>('decide_drafts', { clusterId, add: toAdd(drafts, selection) }));
  });

  const ticked = { properties: selection.properties.size, expenses: selection.expenses.size };
  const isNothingTicked = ticked.properties + ticked.expenses === 0;
  return (
    <>
      <p>
        {agents.length > 0 ? `${listOf(agents)} drafted these. ` : ''}Nothing counts until you add it. Untick
        what’s wrong, or tell your AI what to fix, and it changes the draft.
      </p>
      {room !== null && newHouses > room && (
        <p className="after">
          {room === 0
            ? 'Your street has no room for new houses.'
            : `Your street has room for ${room} of these ${newHouses} houses.`}{' '}
          <MoreRoom contactEmail={contactEmail} />
        </p>
      )}
      {groups.map((group) => (
        <Group
          key={group.key}
          group={group}
          home={homeOf(group.key)}
          selection={selection}
          isRoomGone={isRoomGone}
          onChoose={choose}
        />
      ))}
      {rest.length > 0 && (
        <div className="throw-away">
          <Confirm
            label={isNothingTicked ? 'Throw it all away' : `Throw away the ${rest.length} not ticked`}
            question={`Throw away ${plural(rest.length, 'draft')}?`}
            yes="Throw away"
            onYes={() => op('decide_drafts', { clusterId, add: [], drop: rest })}
          >
            Your own files stay as they are, so your AI can find these again.
          </Confirm>
        </div>
      )}
      <div className="save-bar">
        <button
          type="button"
          className="button"
          disabled={isNothingTicked || add.isBusy}
          onClick={() => add.run()}
        >
          {add.isBusy ? 'Adding…' : isNothingTicked ? 'Nothing ticked' : `Add ${recordWords(ticked)}`}
        </button>
        <Problem error={add.error} />
      </div>
    </>
  );
}

interface GroupProps {
  group: DraftGroup;
  home: Parameters<typeof houseOf>[0] | undefined;
  selection: Selection;
  isRoomGone: boolean;
  onChoose: (ids: string[], isTicked: boolean) => void;
}

function Group({ group, home, selection, isRoomGone, onChoose }: GroupProps) {
  const { kind, name, property, expenses } = group;
  const [isOpen, setOpen] = useState(false);
  const lookAlikes = expenses.filter(({ duplicateOf }) => duplicateOf).length;
  const shown = isOpen ? expenses : expenses.slice(0, Math.max(ROWS_AT_FIRST, lookAlikes));
  const ticked = expenses.filter(({ id }) => selection.expenses.has(id));
  const isAdded = kind !== 'new' || (property !== null && selection.properties.has(property.id));
  const canTick = isAdded && kind !== 'lost';
  const drawn = home ?? (property && { house: null, ...property });
  const heading = (
    <>
      {drawn && <HouseOnLot house={houseOf(drawn)} className={isAdded ? '' : 'off'} />}
      <span>
        <span className="name">{name}</span>
        {describe(group).map((line) => (
          <span key={line} className="soft">
            {line}
          </span>
        ))}
      </span>
    </>
  );
  return (
    <section className="draft-group" aria-label={name}>
      <div className="draft-head">
        <h2>
          {kind === 'new' && property ? (
            <label>
              <input
                type="checkbox"
                checked={isAdded}
                disabled={!isAdded && isRoomGone}
                onChange={(event) => onChoose([property.id], event.target.checked)}
              />
              {heading}
            </label>
          ) : (
            heading
          )}
        </h2>
        {expenses.length > 0 && (
          <p className="draft-sum">
            <span className="soft">
              {ticked.length < expenses.length && `${ticked.length} of `}
              {plural(expenses.length, 'expense')}
            </span>{' '}
            <strong>{dollars(sumOf(ticked))}</strong>
            {canTick && (
              <button
                type="button"
                className="text-button"
                onClick={() =>
                  onChoose(
                    expenses.map(({ id }) => id),
                    ticked.length === 0,
                  )
                }
              >
                {ticked.length === 0 ? 'Tick all' : 'Untick all'}
              </button>
            )}
          </p>
        )}
      </div>
      <ul className="draft-rows">
        {shown.map((expense) => (
          <DraftRow
            key={expense.id}
            expense={expense}
            isTicked={selection.expenses.has(expense.id)}
            isDisabled={!canTick}
            onTick={(isTicked) => onChoose([expense.id], isTicked)}
          />
        ))}
      </ul>
      {shown.length < expenses.length && (
        <button type="button" className="text-button" onClick={() => setOpen(true)}>
          Show all {expenses.length}
        </button>
      )}
    </section>
  );
}

function sumOf(expenses: DraftExpense[]): string {
  return fromCents(expenses.reduce((cents, { amount }) => cents + toCents(amount), 0));
}

function describe({ kind, property, expenses }: DraftGroup): string[] {
  switch (kind) {
    case 'new':
      return property ? detailsOf(property) : [];
    case 'known':
      return [expenses.length > 0 ? 'Already on your street' : 'Already on your street. Nothing new to add.'];
    case 'lost':
      return ['This property is gone. Ask your AI to draft it again, or throw these away.'];
    case 'shared':
      return ['Costs that belong to no single property'];
  }
}

function detailsOf({
  city,
  state,
  zip,
  bedrooms,
  bathrooms,
  squareFeet,
  yearBuilt,
}: DraftProperty): string[] {
  const facts = [
    bedrooms && `${bedrooms} bed`,
    bathrooms && `${bathrooms} bath`,
    squareFeet && `${squareFeet.toLocaleString('en-US')} sq ft`,
    yearBuilt && `built ${yearBuilt}`,
  ].filter(Boolean);
  return [`${city}, ${state} ${zip}`, facts.join(', ')].filter(Boolean);
}

interface DraftRowProps {
  expense: DraftExpense;
  isTicked: boolean;
  isDisabled: boolean;
  onTick: (isTicked: boolean) => void;
}

function DraftRow({ expense, isTicked, isDisabled, onTick }: DraftRowProps) {
  const { spentOn, vendor, name = null, description, category, amount, source, duplicateOf } = expense;
  return (
    <li>
      <label className={isTicked ? '' : 'left-out'}>
        <input
          type="checkbox"
          checked={isTicked}
          disabled={isDisabled}
          onChange={(event) => onTick(event.target.checked)}
        />
        <span className="date">{dayName(spentOn, localDate(new Date()))}</span>
        <span className="vendor">{vendor ?? description ?? 'No name'}</span>
        <span className="category">
          {name ?? CATEGORIES[category].label}
          <span className="soft">{taxLineWords(category, name !== null)}</span>
          {vendor && description && <span className="soft">{description}</span>}
        </span>
        <span className="source">{source}</span>
        <span className="number">{dollars(amount)}</span>
        {duplicateOf && (
          <span className="look-alike">
            <LitWindow /> {lookAlikeWords(duplicateOf)}
          </span>
        )}
      </label>
    </li>
  );
}

function lookAlikeWords({ vendor, source }: NonNullable<DraftExpense['duplicateOf']>): string {
  const twin =
    source === null
      ? `You already have this amount${vendor ? ` to ${vendor}` : ''} on this day.`
      : `Same day and amount as ${source}.`;
  return `${twin} Tick it if it’s another one.`;
}
