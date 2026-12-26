import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import type { CategoryId } from '../../shared/categories.ts';
import { dayName, localDate, taxLineWords } from '../../shared/format.ts';
import { dollars } from '../../shared/money.ts';
import type { ExpenseName } from '../../shared/records.ts';
import { plural, t } from '../../shared/translate.ts';
import { useRole } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { expensesPath } from '../links.ts';
import { tx } from '../rich.tsx';
import { ClusterSelect, useChosenCluster } from '../ui/ClusterSelect.tsx';
import { Confirm } from '../ui/Confirm.tsx';
import { CategorySelect, lineLabel } from '../ui/ExpenseInputs.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { Page } from '../ui/Shell.tsx';

const TITLE = t`Your names`;

export function ExpenseNamesPage() {
  const cluster = useChosenCluster();
  if (cluster) return <ExpenseNames key={cluster.id} clusterId={cluster.id} />;
  return (
    <Page title={TITLE} back={{ to: '/expenses', label: t`Expenses` }}>
      <p>{t`Nothing is shared with you yet.`}</p>
    </Page>
  );
}

function ExpenseNames({ clusterId }: { clusterId: string }) {
  const { canWrite } = useRole(clusterId);
  const { data: names, error } = useRead('list_expense_names', { clusterId });
  const [open, setOpen] = useState<string | null>(null);
  const close = () => setOpen(null);
  return (
    <Page title={TITLE} back={{ to: `/expenses?cluster=${clusterId}`, label: t`Expenses` }}>
      <div className="toolbar">
        <ClusterSelect value={clusterId} />
        {canWrite && open !== 'new' && (
          <button
            type="button"
            className="button quiet last"
            onClick={() => setOpen('new')}
          >{t`Add a name`}</button>
        )}
      </div>
      <p className="after">{t`Call things what you like. Each name remembers its line on the tax form, so your words and the IRS’s always add up to the same money.`}</p>
      <Problem error={error} />
      {open === 'new' && <NameForm clusterId={clusterId} onClose={close} />}
      {names?.length === 0 && open !== 'new' && (
        <p className="nothing">{t`None yet. Type one under “What for” when you add an expense.`}</p>
      )}
      <ul className="rows after">
        {names?.map((name) => (
          <li key={name.id}>
            {open === name.id ? (
              <NameForm clusterId={clusterId} name={name} others={names} onClose={close} />
            ) : (
              <NameRow
                name={name}
                clusterId={clusterId}
                onEdit={canWrite ? () => setOpen(name.id) : undefined}
              />
            )}
          </li>
        ))}
      </ul>
    </Page>
  );
}

interface NameRowProps {
  name: ExpenseName;
  clusterId: string;
  onEdit: (() => void) | undefined;
}

function NameRow({ name: expenseName, clusterId, onEdit }: NameRowProps) {
  const { id, name, category, count, total, lastUsedOn, elsewhere } = expenseName;
  const today = localDate(new Date());
  return (
    <div className="row">
      <span className="grow">
        <span className="name">{name}</span>
        <span className="soft">
          {taxLineWords(category, true)}
          {elsewhere > 0 && t`. ${elsewhere} of ${count} on another line`}
        </span>
      </span>
      {lastUsedOn && (
        <span className="soft">{tx`${plural(count, 'time')}, last ${dayName(lastUsedOn, today)}`}</span>
      )}
      {count > 0 && (
        <span className="number">
          <Link to={expensesPath({ cluster: clusterId, year: 'all', name: id })}>{dollars(total)}</Link>
        </span>
      )}
      {onEdit && (
        <button
          type="button"
          className="text-button quiet"
          onClick={onEdit}
          aria-label={t`Edit ${name}`}
        >{t`Edit`}</button>
      )}
    </div>
  );
}

type Moving = 'none' | 'year' | 'all';

const BEGINNING = '1900-01-01';

interface NameFormProps {
  clusterId: string;
  name?: ExpenseName;
  others?: ExpenseName[];
  onClose: () => void;
}

function NameForm({ clusterId, name: saved, others = [], onClose }: NameFormProps) {
  const [name, setName] = useState(saved?.name ?? '');
  const [category, setCategory] = useState<CategoryId | ''>(saved?.category ?? '');
  const [moving, setMoving] = useState<Moving>('none');
  const isRetied = saved !== undefined && category !== saved.category && saved.count > saved.elsewhere;
  const thisYear = localDate(new Date()).slice(0, 4);
  const since = { none: null, year: `${thisYear}-01-01`, all: BEGINNING }[moving];
  const save = useAction(async () => {
    if (saved) {
      await op('update_expense_name', {
        nameId: saved.id,
        name,
        category,
        ...(isRetied && since !== null ? { moveExpensesSince: since } : {}),
      });
    } else {
      await op('create_expense_name', { clusterId, name, category });
    }
    onClose();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  return (
    <form className="inline-form" onSubmit={submit}>
      <Field label={t`Your name for it`}>
        {(ids) => (
          <input
            {...ids}
            required
            maxLength={80}
            autoComplete="off"
            value={name}
            // biome-ignore lint/a11y/noAutofocus: the person just opened this form
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
        )}
      </Field>
      <Field label={t`Tax line`}>
        {({ id }) => <CategorySelect id={id} value={category} onChange={setCategory} />}
      </Field>
      {isRetied && (
        <Field label={t`What about the ones you already have?`} className="wide">
          {(ids) => (
            <select {...ids} value={moving} onChange={(event) => setMoving(event.target.value as Moving)}>
              <option value="none">{tx`Leave them under ${lineLabel(saved.category)}`}</option>
              <option value="year">{tx`Move the ones from ${thisYear}`}</option>
              <option value="all">{t`Move all of them`}</option>
            </select>
          )}
        </Field>
      )}
      {isRetied && moving === 'all' && (
        <p className="hint wide">{t`That changes years you may have filed already. Ask your tax preparer first.`}</p>
      )}
      <div className="form-actions">
        <button type="submit" className="button" disabled={save.isBusy}>
          {save.isBusy ? t`Saving…` : saved ? t`Save` : t`Add it`}
        </button>
        <button type="button" className="text-button" onClick={onClose}>{t`Cancel`}</button>
        {saved && <RemoveName name={saved} others={others.filter(({ id }) => id !== saved.id)} />}
      </div>
      <Problem error={save.error} />
    </form>
  );
}

function RemoveName({
  name: { id: nameId, name, count },
  others,
}: {
  name: ExpenseName;
  others: ExpenseName[];
}) {
  const [moveTo, setMoveTo] = useState('');
  return (
    <Confirm
      label={t`Remove`}
      question={t`Remove “${name}”?`}
      yes={t`Remove it`}
      onYes={() => op('delete_expense_name', { nameId, ...(moveTo ? { moveToNameId: moveTo } : {}) })}
    >
      {count === 0 && t`Nothing uses it.`}
      {count > 0 && t`Its ${plural(count, 'expense')} stay, each on the same tax line.`}
      {count > 0 && others.length > 0 && (
        <select
          aria-label={t`Call them something else`}
          className="input after"
          value={moveTo}
          onChange={(event) => setMoveTo(event.target.value)}
        >
          <option value="">{t`Without a name`}</option>
          {others.map((other) => (
            <option key={other.id} value={other.id}>{tx`Call them “${other.name}”`}</option>
          ))}
        </select>
      )}
    </Confirm>
  );
}
