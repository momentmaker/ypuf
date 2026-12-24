import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { asDone, dayName, dayOf, localDate } from '../../shared/format.ts';
import {
  BOOKINGS_A_WEEK,
  type HouseRules,
  MOST_REMINDER_DAYS,
  REMINDER_GAP_DAYS,
} from '../../shared/house-rules.ts';
import type { Vendor } from '../../shared/repairs.ts';
import { useRole } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { startRules, toRules, withVendor } from '../house-rules.ts';
import { ClusterSelect, useChosenCluster } from '../ui/ClusterSelect.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';

export function HouseRulesPage() {
  const cluster = useChosenCluster();
  return (
    <Page title="House rules" subtitle="What your AI may do without asking">
      {cluster ? <Rules key={cluster.id} clusterId={cluster.id} /> : <p>Nothing is shared with you yet.</p>}
    </Page>
  );
}

function Rules({ clusterId }: { clusterId: string }) {
  const { isAdmin } = useRole(clusterId);
  const { data: rules, error } = useRead('get_house_rules', { clusterId });
  const { data: vendors, error: vendorError } = useRead('list_vendors', { clusterId });
  return (
    <div className="settings house-rules">
      <ClusterSelect value={clusterId} />
      <p className="lead">
        Your AI keeps the books without asking. It asks you before it books a repair, writes to a tenant,
        deletes something, or lets someone in. Tick what it can just go ahead with. ypuf checks every time,
        whichever AI you use.
      </p>
      <Problem error={error ?? vendorError} />
      {rules && vendors && (
        <RulesForm key={rules.updatedAt} rules={rules} vendors={vendors} isAdmin={isAdmin} />
      )}
      <Lately clusterId={clusterId} />
    </div>
  );
}

interface RulesFormProps {
  rules: HouseRules;
  vendors: Vendor[];
  isAdmin: boolean;
}

function RulesForm({ rules, vendors, isAdmin }: RulesFormProps) {
  const [typed, setTyped] = useState(() => startRules(rules));
  const change = (to: Partial<typeof typed>) => setTyped((now) => ({ ...now, ...to }));
  const isChanged = JSON.stringify(typed) !== JSON.stringify(startRules(rules));
  const save = useAction(() => op('set_house_rules', { clusterId: rules.clusterId, ...toRules(typed) }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  return (
    <form onSubmit={submit}>
      <fieldset className="rule-list" disabled={!isAdmin}>
        <legend className="unseen">House rules</legend>
        <div className="rule">
          <label className="check">
            <input
              type="checkbox"
              checked={typed.reminds}
              onChange={(event) => change({ reminds: event.target.checked })}
            />
            <span className="name">Remind tenants when rent is late</span>
          </label>
          {typed.reminds && (
            <div className="rule-more">
              <Field label="Days after it was due">
                {(ids) => (
                  <input
                    {...ids}
                    type="number"
                    required
                    min={1}
                    max={MOST_REMINDER_DAYS}
                    value={typed.days}
                    onChange={(event) => change({ days: event.target.value })}
                  />
                )}
              </Field>
              <p className="hint">
                A short, kind message that ypuf writes. At most one every {REMINDER_GAP_DAYS} days.
              </p>
            </div>
          )}
        </div>
        <div className="rule">
          <label className="check">
            <input
              type="checkbox"
              checked={typed.books}
              onChange={(event) => change({ books: event.target.checked })}
            />
            <span className="name">Book small repairs, and tell the tenant who’s coming</span>
          </label>
          {typed.books && (
            <div className="rule-more">
              <Field label="Up to this much each">
                {(ids) => (
                  <input
                    {...ids}
                    className="amount"
                    inputMode="decimal"
                    required
                    value={typed.limit}
                    onChange={(event) => change({ limit: event.target.value })}
                  />
                )}
              </Field>
              <WithWhom
                vendors={vendors}
                chosen={typed.vendorIds}
                onChange={(vendorIds) => change({ vendorIds })}
              />
              <p className="hint">After {BOOKINGS_A_WEEK} in a week, it asks you again.</p>
            </div>
          )}
        </div>
        <div className="rule">
          <label className="check">
            <input
              type="checkbox"
              checked={typed.warnsOfFreeze}
              onChange={(event) => change({ warnsOfFreeze: event.target.checked })}
            />
            <span className="name">Tell tenants when a hard freeze is coming</span>
          </label>
          {typed.warnsOfFreeze && (
            <div className="rule-more">
              <p className="hint">
                How to keep the pipes from bursting, and where their water shuts off. Once for each freeze.
              </p>
            </div>
          )}
        </div>
        <Field
          label="Anything else it should know"
          hint="Your AI reads this first. ypuf can’t check that it listens."
          className="rule"
        >
          {(ids) => (
            <textarea
              {...ids}
              rows={4}
              maxLength={5000}
              placeholder="Nobody comes before 9 in the morning. Elena works nights, so call her after 2."
              value={typed.notes}
              onChange={(event) => change({ notes: event.target.value })}
            />
          )}
        </Field>
      </fieldset>
      {!isAdmin && <p className="soft after">Only an admin can change these.</p>}
      {isChanged ? (
        <div className="form-actions">
          <button type="submit" className="button" disabled={save.isBusy}>
            {save.isBusy ? 'Saving…' : 'Save the rules'}
          </button>
        </div>
      ) : (
        rules.updatedAt && (
          <p className="soft after" role="status">
            Saved {dayName(localDate(new Date(rules.updatedAt)), localDate(new Date()))}
          </p>
        )
      )}
      <Problem error={save.error} />
    </form>
  );
}

interface WithWhomProps {
  vendors: Vendor[];
  chosen: string[];
  onChange: (chosen: string[]) => void;
}

function WithWhom({ vendors, chosen, onChange }: WithWhomProps) {
  if (vendors.length === 0) {
    return (
      <p>
        It needs someone to call. <Link to="/repairs#people">Add your plumber or handyman</Link> first.
      </p>
    );
  }
  return (
    <fieldset className="options">
      <legend>With</legend>
      {vendors.map(({ id, name, trade }) => (
        <label key={id}>
          <input
            type="checkbox"
            checked={chosen.includes(id)}
            onChange={(event) => onChange(withVendor(chosen, id, event.target.checked))}
          />
          <span>
            {name}
            {trade && <span className="soft"> {trade}</span>}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

const SHOWN = 10;

function Lately({ clusterId }: { clusterId: string }) {
  const today = localDate(new Date());
  const { data: entries } = useRead('list_activity', { clusterId, isByHouseRule: true, limit: SHOWN });
  if (!entries || entries.length === 0) return null;
  return (
    <Section title="What it did without asking">
      <ul className="rows changes">
        {entries.map(({ id, agent, summary, houseRule, createdAt }) => (
          <li key={id} className="row">
            <span className="grow">
              {asDone(summary)}
              <span className="soft">{houseRule}</span>
            </span>
            <span className="soft">
              {agent}, {dayName(dayOf(createdAt), today)}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}
