import { useState } from 'react';
import { Link } from 'react-router';
import { CATEGORIES } from '../../shared/categories.ts';
import { dayName, dayOf, listOf, localDate } from '../../shared/format.ts';
import type { Asked } from '../../shared/home.ts';
import { type HouseRules, MOST_REMINDERS, REMINDER_GAP_DAYS } from '../../shared/house-rules.ts';
import { questionWords } from '../../shared/question-words.ts';
import type { AskedAt } from '../../shared/questions.ts';
import type { Habits, StoreHabit } from '../../shared/records.ts';
import { known, plural, t } from '../../shared/translate.ts';
import { useAccount, useRole } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { useHomes, usePropertyNames } from '../properties.ts';
import { tx } from '../rich.tsx';
import { useSite } from '../site.tsx';
import { AiRules } from '../ui/AiRules.tsx';
import { AnswerOffer } from '../ui/AnswerOffer.tsx';
import { ClusterSelect, useChosenCluster } from '../ui/ClusterSelect.tsx';
import { Problem } from '../ui/Field.tsx';
import type { Finished } from '../ui/NeedAction.tsx';
import { NotifySwitch } from '../ui/NotifySwitch.tsx';
import { Page } from '../ui/Shell.tsx';
import { SwitchRow } from '../ui/Switch.tsx';
import '../ui/switch.css';

export function ByItselfPage() {
  const cluster = useChosenCluster();
  return (
    <Page
      title={t`By itself`}
      heading={t`What ypuf does`}
      subtitle={t`It does these without asking. Turn off what you’d rather do yourself.`}
    >
      {cluster ? (
        <ByItself key={cluster.id} clusterId={cluster.id} />
      ) : (
        <p>{t`Nothing is shared with you yet.`}</p>
      )}
    </Page>
  );
}

function ByItself({ clusterId }: { clusterId: string }) {
  const { isAdmin, canWrite } = useRole(clusterId);
  const { data: rules, error } = useRead('get_house_rules', { clusterId });
  const { data: habits, error: habitsError } = useRead('get_habits', { clusterId });
  return (
    <div className="settings house-rules">
      <OpenOffer />
      <ClusterSelect value={clusterId} />
      <Problem error={error ?? habitsError} />
      {rules && habits && (
        <>
          <h2>{t`For your tenants`}</h2>
          <Messages rules={rules} last={habits.last} isAdmin={isAdmin} />
          <h2>{t`In your books`}</h2>
          <Books clusterId={clusterId} habits={habits} canWrite={canWrite} />
          <h2>{t`For you`}</h2>
          <ForYou />
          <p className="rule-lead">{t`When somebody reports from a sticker that something can’t wait, everyone who manages the place gets an email right away.`}</p>
          <p className="rule-lead">{t`It also puts the next bill on your list once you paid one, adds each year’s property tax with a good guess, and keeps a signed lease in your records. When you do something the same way three times, it offers to take over.`}</p>
          <p className="rule-lead">{t`It never signs, pays, or moves money by itself, and it never writes to a court or a county.`}</p>
          <AiRules rules={rules} isAdmin={isAdmin} />
        </>
      )}
    </div>
  );
}

/** What it offers right now. Links to an offer lead here, whichever rentals it's about. */
function OpenOffer() {
  const { homes } = useHomes();
  const [done, setDone] = useState<Finished | null>(null);
  const [open] = homes?.flatMap((home) => home.needs.map((need) => ({ need, home }))).filter(isOffer) ?? [];
  const undo = useAction(async () => {
    await done?.undo?.();
    setDone(null);
  });
  if (done) {
    return (
      <div className="open-offer" role="status">
        {done.words}.{' '}
        <button type="button" className="text-button" disabled={undo.isBusy} onClick={() => undo.run()}>
          {t`Undo`}
        </button>
        <Problem error={undo.error} />
      </div>
    );
  }
  if (!open) return null;
  const { title, about } = questionWords([open], localDate(new Date()));
  return (
    <section className="open-offer">
      <h2>{title}</h2>
      <p>{about}</p>
      <p className="form-actions">
        <AnswerOffer need={open.need} clusterId={open.home.clusterId} onFinish={setDone} />
      </p>
    </section>
  );
}

const isOffer = (one: AskedAt): one is AskedAt & { need: Extract<Asked, { kind: 'offer' }> } =>
  one.need.kind === 'offer';

/** Such as "Last on Dec 23". */
function lastWords(at: string | null | undefined, never: string): string {
  return at ? t`Last on ${dayName(dayOf(at), localDate(new Date()))}` : never;
}

interface MessagesProps {
  rules: HouseRules;
  last: Habits['last'];
  isAdmin: boolean;
}

const WAITS = [1, 2, 3, 4, 5, 7, 10, 14];
const USUAL_WAIT = 3;

function Messages({ rules, last, isAdmin }: MessagesProps) {
  const { clusterId, reminderDays, tellsOfVisits, warnsOfFreeze, remindsSigners } = rules;
  const { user } = useAccount();
  const turn = useAction((change: Partial<HouseRules>) => op('set_message_rules', { clusterId, ...change }));
  const row = { isBusy: turn.isBusy, isLocked: !isAdmin };
  const notYet = t`Not yet`;
  const waits = [...new Set([...WAITS, reminderDays ?? USUAL_WAIT])].toSorted((a, b) => a - b);
  return (
    <>
      <p className="rule-lead">{tx`By email, in your name, from 9 to 7. Answers come to ${user.email}.`}</p>
      <ul className="switches">
        <SwitchRow
          {...row}
          name={t`Writes to tenants who are late`}
          about={lastWords(last.reminders, reminderDays === null ? t`You do this yourself` : notYet)}
          isOn={reminderDays !== null}
          onTurn={(isOn) => turn.run({ reminderDays: isOn ? USUAL_WAIT : null })}
        >
          <div className="switch-more">
            <label>
              <span className="unseen">{t`Days after it was due`}</span>
              <select
                className="input"
                value={reminderDays ?? USUAL_WAIT}
                disabled={!isAdmin || turn.isBusy}
                onChange={(event) => turn.run({ reminderDays: Number(event.target.value) })}
              >
                {waits.map((days) => (
                  <option key={days} value={days}>
                    {t`${plural(days, 'day')} after it was due`}
                  </option>
                ))}
              </select>
            </label>
            <span className="soft">{tx`At most one every ${REMINDER_GAP_DAYS} days, and ${MOST_REMINDERS} in all. After that, it’s up to you.`}</span>
          </div>
        </SwitchRow>
        <SwitchRow
          {...row}
          name={t`Tells tenants who’s coming for a repair, and when`}
          about={lastWords(last.visits, tellsOfVisits ? notYet : t`You do this yourself`)}
          isOn={tellsOfVisits}
          onTurn={(isOn) => turn.run({ tellsOfVisits: isOn })}
        />
        <SwitchRow
          {...row}
          name={t`Warns tenants about a hard freeze`}
          about={lastWords(last.freeze, warnsOfFreeze ? t`Not this winter yet` : t`You do this yourself`)}
          isOn={warnsOfFreeze}
          onTurn={(isOn) => turn.run({ warnsOfFreeze: isOn })}
        />
        <SwitchRow
          {...row}
          name={t`Reminds whoever hasn’t signed a paper, once`}
          about={lastWords(last.signing, remindsSigners ? t`After 3 days` : t`You do this yourself`)}
          isOn={remindsSigners}
          onTurn={(isOn) => turn.run({ remindsSigners: isOn })}
        />
      </ul>
      <Problem error={turn.error} />
      {!isAdmin && <p className="soft after">{t`Only an admin can change these.`}</p>}
      <Preview rules={rules} />
    </>
  );
}

/** Who would hear from ypuf right now, so nobody turns something on and wonders. */
function Preview({ rules }: { rules: HouseRules }) {
  const site = useSite();
  const { clusterId, reminderDays, tellsOfVisits, warnsOfFreeze } = rules;
  const isAny = reminderDays !== null || tellsOfVisits || warnsOfFreeze;
  const { data: due } = useRead(
    'preview_messages',
    isAny ? { clusterId, reminderDays, tellsOfVisits, warnsOfFreeze } : null,
  );
  if (!isAny || !due) return null;
  if (due.length === 0) {
    return <p className="soft after" role="status">{t`Right now, nobody would hear from it.`}</p>;
  }
  return (
    <div className="rule-preview" role="status">
      <p>{t`Next, it writes to:`}</p>
      <ul className="rows">
        {due.map(({ leaseId, place, tenants, to, subject, body }) => (
          <li key={`${leaseId} ${subject}`}>
            <details className="more">
              <summary>
                {listOf(tenants)}:{' '}
                <span className="soft">
                  {to.length === 0 ? t`${place}. No email address yet, so nothing goes out` : subject}
                </span>
              </summary>
              <p className="letter" lang="en">
                {body}
              </p>
            </details>
          </li>
        ))}
      </ul>
      {site?.isDemo && <p className="soft after">{t`A demo sends no email, whatever you turn on.`}</p>}
    </div>
  );
}

interface BooksProps {
  clusterId: string;
  habits: Habits;
  canWrite: boolean;
}

function Books({ clusterId, habits, canWrite }: BooksProps) {
  const names = new Map(usePropertyNames(clusterId)?.map(({ id, name }) => [id, name]));
  const placeOf = (id: string | null) => (id === null ? t`All properties` : (names.get(id) ?? ''));
  // One that was turned off just now stays, so that it can go back on.
  const [seen, setSeen] = useState(habits.bills);
  const isNew = habits.bills.some((bill) => !seen.some(({ id }) => id === bill.id));
  if (isNew) setSeen([...seen, ...habits.bills.filter((bill) => !seen.some(({ id }) => id === bill.id))]);
  if (seen.length === 0 && habits.stores.length === 0) {
    return (
      <p className="rule-lead">
        {tx`Nothing yet. A bill that your bank pays can write itself down. ${<Link to="/bills">{t`See your bills`}</Link>}`}
      </p>
    );
  }
  return (
    <ul className="switches">
      {seen.map((bill) => (
        <BillSwitch
          key={bill.id}
          bill={bill}
          place={placeOf(bill.propertyId)}
          isOn={habits.bills.some(({ id }) => id === bill.id)}
          canWrite={canWrite}
        />
      ))}
      {habits.stores.map((store) => (
        <StoreSwitch
          key={store.id}
          clusterId={clusterId}
          store={store}
          place={placeOf(store.propertyId)}
          canWrite={canWrite}
        />
      ))}
    </ul>
  );
}

interface BillSwitchProps {
  bill: Habits['bills'][number];
  place: string;
  isOn: boolean;
  canWrite: boolean;
}

function BillSwitch({ bill, place, isOn, canWrite }: BillSwitchProps) {
  const turn = useAction((paysItself: boolean) => op('update_bill', { billId: bill.id, paysItself }));
  const next = dayName(bill.dueOn, localDate(new Date()));
  return (
    <SwitchRow
      name={t`Writes down “${known(bill.title)}” on its day`}
      about={isOn ? t`${place}, next on ${next}` : t`${place}, on your list from now on`}
      isOn={isOn}
      isBusy={turn.isBusy}
      isLocked={!canWrite}
      onTurn={turn.run}
      error={turn.error}
    />
  );
}

interface StoreSwitchProps {
  clusterId: string;
  store: StoreHabit;
  place: string;
  canWrite: boolean;
}

function StoreSwitch({ clusterId, store, place, canWrite }: StoreSwitchProps) {
  const turn = useAction((isOn: boolean) => op('set_store_habit', { clusterId, habitId: store.id, isOn }));
  const where = [store.name ?? CATEGORIES[store.category].label, place].join(', ');
  return (
    <SwitchRow
      name={t`Files receipts from ${store.store}`}
      about={[where, store.lastAt && lastWords(store.lastAt, '')].filter(Boolean).join('. ')}
      isOn={store.isOn}
      isBusy={turn.isBusy}
      isLocked={!canWrite}
      onTurn={turn.run}
      error={turn.error}
    />
  );
}

/** These belong to the person, whichever rentals they look at. */
function ForYou() {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  const { data: report } = useRead('get_report', { timeZone });
  const { data: receipts } = useRead('get_receipt_reading');
  const { data: backup } = useRead('get_backup');
  const email = useAction((isOn: boolean) => op('set_report_email', isOn ? { isOn, timeZone } : { isOn }));
  const reading = useAction((isOn: boolean) => op('set_receipt_reading', { isOn }));
  return (
    <ul className="switches">
      <NotifySwitch />
      {report && (
        <SwitchRow
          name={t`Emails you your week every Monday`}
          about={<Link to="/report">{t`See this week`}</Link>}
          isOn={report.email !== null}
          isBusy={email.isBusy}
          onTurn={email.run}
          error={email.error}
        />
      )}
      {receipts?.reading && (
        <SwitchRow
          name={t`Reads your receipts and fills in the form`}
          about={t`It sends each one to Claude, an AI made by Anthropic, which doesn’t train on it`}
          isOn={receipts.reading.isOn === true}
          isBusy={reading.isBusy}
          onTurn={reading.run}
          error={reading.error}
        />
      )}
      {backup && (
        <li className="switch-row">
          <div className="row">
            <span className="grow">
              <span className="name">{t`Backs everything up once a week`}</span>
              <span className="soft">
                {backup.backup ? t`To ${backup.backup.bucket}` : t`To storage that you own`}
              </span>
            </span>
            <Link className="text-button" to="/backup">
              {backup.backup ? t`See it` : t`Set it up`}
            </Link>
          </div>
        </li>
      )}
    </ul>
  );
}
