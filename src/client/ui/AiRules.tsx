import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { asDone, dayName, dayOf, localDate } from '../../shared/format.ts';
import { BOOKINGS_A_WEEK, type HouseRules } from '../../shared/house-rules.ts';
import type { Vendor } from '../../shared/repairs.ts';
import { say, t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { startRules, toRules, withVendor } from '../house-rules.ts';
import { tx } from '../rich.tsx';
import { Field, Problem } from './Field.tsx';
import { Section } from './Section.tsx';

/** What the owner's own AI may do without asking, and what it did. */
export function AiRules({ rules, isAdmin }: { rules: HouseRules; isAdmin: boolean }) {
  const { clusterId } = rules;
  const { data: vendors, error } = useRead('list_vendors', { clusterId });
  return (
    <>
      <Problem error={error} />
      {vendors && (
        // A switch on the same page changes the rules, too. What is typed here has to stay then.
        <RulesForm
          key={JSON.stringify([rules.repairs, rules.notes])}
          rules={rules}
          vendors={vendors}
          isAdmin={isAdmin}
        />
      )}
      <Lately clusterId={clusterId} />
    </>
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
  const save = useAction(() => op('set_house_rules', toRules(typed, rules)));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  return (
    <form onSubmit={submit}>
      <h2>{t`Your AI goes ahead`}</h2>
      <p className="rule-lead">{t`It keeps the books without asking. It asks before it books a repair, deletes something, or lets someone in. ypuf checks every time, whichever AI you use.`}</p>
      <fieldset className="rule-list" disabled={!isAdmin}>
        <legend className="unseen">{t`What your AI may do`}</legend>
        <div className="rule">
          <label className="check">
            <input
              type="checkbox"
              checked={typed.books}
              onChange={(event) => change({ books: event.target.checked })}
            />
            <span className="name">{t`Book small repairs, and tell the tenant who’s coming`}</span>
          </label>
          {typed.books && (
            <div className="rule-more">
              <Field label={t`Up to this much each`}>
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
              <p className="hint">{tx`After ${BOOKINGS_A_WEEK} in a week, it asks you again.`}</p>
            </div>
          )}
        </div>
        <Field
          label={t`Anything else it should know`}
          hint={t`Your AI reads this first. ypuf can’t check that it listens.`}
          className="rule"
        >
          {(ids) => (
            <textarea
              {...ids}
              rows={4}
              maxLength={5000}
              placeholder={t`Nobody comes before 9 in the morning. Elena works nights, so call her after 2.`}
              value={typed.notes}
              onChange={(event) => change({ notes: event.target.value })}
            />
          )}
        </Field>
      </fieldset>
      {!isAdmin && <p className="soft after">{t`Only an admin can change these.`}</p>}
      {isChanged ? (
        <div className="form-actions">
          <button type="submit" className="button" disabled={save.isBusy}>
            {save.isBusy ? t`Saving…` : t`Save the rules`}
          </button>
        </div>
      ) : (
        rules.updatedAt && (
          <p className="soft after" role="status">
            {tx`Saved ${dayName(localDate(new Date(rules.updatedAt)), localDate(new Date()))}`}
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
      <p>{tx`It needs someone to call. ${<Link to="/repairs#people">{t`Add your plumber or handyman`}</Link>} first.`}</p>
    );
  }
  return (
    <fieldset className="options">
      <legend>{t`With`}</legend>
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
    <Section title={t`What went ahead without asking`}>
      <ul className="rows changes">
        {entries.map(({ id, agent, summary, houseRule, createdAt }) => (
          <li key={id} className="row">
            <span className="grow">
              {asDone(summary)}
              <span className="soft">{say(houseRule ?? '')}</span>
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
