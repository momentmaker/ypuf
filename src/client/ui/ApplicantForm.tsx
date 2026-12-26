import { type ReactNode, useState } from 'react';
import {
  type AdTerms,
  applicantPoints,
  HOW_LONG,
  type HomeRules,
  type HowLong,
  MOST_ADULTS,
  MOST_PEOPLE,
} from '../../shared/applying.ts';
import { wholeAmount } from '../../shared/format.ts';
import { ACKNOWLEDGMENT, FAIR_HOUSING, okayWords } from '../../shared/papers/before.ts';
import { isNone } from '../../shared/papers/common.ts';
import { isEnglish, say, t } from '../../shared/translate.ts';
import { asksBefore, type TypedGroup, type TypedPart } from '../applicant-draft.ts';
import { useAction } from '../data.ts';
import { tx } from '../rich.tsx';
import { Field, Problem } from './Field.tsx';
import { Section } from './Section.tsx';
import './applicant-form.css';

/** As in HOW_LONG_WORDS, which is what the paper says. */
const LIVED_THERE: Record<HowLong, string> = {
  under_1: t`Less than a year`,
  under_2: t`1 to 2 years`,
  over_2: t`More than 2 years`,
};

interface ApplicantFormProps {
  /** The rent and the rules, word for word as on the paper that they sign. */
  rules: AdTerms;
  /** How to reach the owner, from the ad. */
  contact: string | null;
  part: TypedPart;
  onPart: (part: TypedPart) => void;
  /** Null for somebody who applies together with whoever started it. */
  group: TypedGroup | null;
  onGroup?: (group: TypedGroup) => void;
  onSend: (signature: string) => Promise<unknown>;
}

export function ApplicantForm({ rules, contact, part, onPart, group, onGroup, onSend }: ApplicantFormProps) {
  const [signature, setSignature] = useState('');
  const [hasAgreed, setAgreed] = useState(false);
  const send = useAction(
    () => onSend(signature),
    async () => {},
  );
  const typeInto = (field: keyof TypedPart) => ({
    value: part[field],
    onChange: (event: { target: { value: string } }) => onPart({ ...part, [field]: event.target.value }),
  });
  return (
    <form
      className="applicant-form"
      onSubmit={(event) => {
        event.preventDefault();
        void send.run();
      }}
    >
      <Section title={t`You`}>
        <div className="form">
          <Field label={t`Full name`}>
            {(ids) => <input {...ids} {...typeInto('name')} required maxLength={100} autoComplete="name" />}
          </Field>
          <div className="applicant-row">
            <Field label={t`Phone`}>
              {(ids) => (
                <input
                  {...ids}
                  {...typeInto('phone')}
                  required
                  type="tel"
                  maxLength={40}
                  autoComplete="tel"
                />
              )}
            </Field>
            <Field label={t`Email address`}>
              {(ids) => (
                <input
                  {...ids}
                  {...typeInto('email')}
                  required
                  type="email"
                  maxLength={200}
                  autoComplete="email"
                />
              )}
            </Field>
          </div>
        </div>
      </Section>
      {group && onGroup && <WhoAndWhen group={group} onGroup={onGroup} />}
      <Section title={t`Where you live now`}>
        <div className="form">
          <Field label={t`Address`}>
            {(ids) => (
              <input
                {...ids}
                {...typeInto('address')}
                required
                maxLength={200}
                autoComplete="street-address"
              />
            )}
          </Field>
          <Field label={t`For how long?`}>
            {(ids) => (
              <select {...ids} {...typeInto('livedThere')} required>
                <option value="" disabled>
                  {t`Pick one`}
                </option>
                {HOW_LONG.map((one) => (
                  <option key={one} value={one}>
                    {LIVED_THERE[one]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <div className="applicant-row">
            <Field label={t`Rent a month`} hint={t`Leave it empty if you pay none.`}>
              {(ids) => <input {...ids} {...typeInto('rentNow')} inputMode="decimal" />}
            </Field>
            <Field label={t`Your landlord there`} hint={t`Their name, and a phone number or email.`}>
              {(ids) => <input {...ids} {...typeInto('landlord')} maxLength={200} autoComplete="off" />}
            </Field>
          </div>
          <Field label={t`Why are you leaving?`} hint={t`You can leave this empty.`}>
            {(ids) => <input {...ids} {...typeInto('leaving')} maxLength={300} autoComplete="off" />}
          </Field>
          {asksBefore(part) && (
            <>
              <Field label={t`Where did you live before that?`}>
                {(ids) => (
                  <input
                    {...ids}
                    {...typeInto('addressBefore')}
                    required
                    maxLength={200}
                    autoComplete="off"
                  />
                )}
              </Field>
              <Field label={t`Your landlord there`} hint={t`Leave it empty if you had none.`}>
                {(ids) => (
                  <input {...ids} {...typeInto('landlordBefore')} maxLength={200} autoComplete="off" />
                )}
              </Field>
            </>
          )}
        </div>
      </Section>
      <Section title={t`Work and income`}>
        <div className="form">
          <Field label={t`Your income a month, before taxes`} hint={t`Everything that you want counted.`}>
            {(ids) => (
              <input {...ids} {...typeInto('income')} required inputMode="decimal" placeholder="4200" />
            )}
          </Field>
          <Field label={t`Where does it come from?`} hint={t`Such as where you work, and since when.`}>
            {(ids) => <textarea {...ids} {...typeInto('incomeFrom')} required rows={2} maxLength={500} />}
          </Field>
          <Field
            label={t`Anything else they should know?`}
            hint={t`If something in your rental, credit, or criminal history could come up, you can explain it here.`}
          >
            {(ids) => <textarea {...ids} {...typeInto('more')} rows={3} maxLength={2000} />}
          </Field>
        </div>
      </Section>
      <Section title={t`Before you send it`}>
        <div className="form">
          <p>
            {t`The rent is ${wholeAmount(rules.rent)} a month.`}{' '}
            {rules.deposit !== null && t`The deposit is ${wholeAmount(rules.deposit)}.`}
          </p>
          <details className="more" open={send.error?.code === 'conflict' || undefined}>
            <summary>{t`How ${rules.landlord} chooses`}</summary>
            <Rules rules={rules} />
          </details>
          <p className="applicant-legal">
            <InBoth words={ACKNOWLEDGMENT} />
          </p>
          <p>
            <InBoth words={okayWords(rules.landlord)} />
          </p>
          <Field label={t`Type your full name to sign`}>
            {(ids) => (
              <input
                {...ids}
                required
                maxLength={100}
                autoComplete="off"
                value={signature}
                onChange={(event) => setSignature(event.target.value)}
              />
            )}
          </Field>
          <div className="applicant-consent">
            <label className="check">
              <input
                type="checkbox"
                required
                checked={hasAgreed}
                onChange={(event) => setAgreed(event.target.checked)}
              />
              {t`I agree to sign this on a screen`}
            </label>
            <details className="more">
              <summary>{t`What that means`}</summary>
              <ul>
                {applicantPoints(rules.landlord, contact).map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </details>
          </div>
          <div className="form-actions">
            <button type="submit" className="button" disabled={send.isBusy}>
              {send.isBusy ? t`Sending…` : t`Send my application`}
            </button>
          </div>
          <Problem error={send.error} />
        </div>
      </Section>
    </form>
  );
}

/** They sign the English words. Whoever reads the page in another language gets both. */
function InBoth({ words }: { words: string }): ReactNode {
  if (isEnglish()) return words;
  return (
    <>
      <span lang="en">{words}</span>
      <br />
      {say(words)}
    </>
  );
}

/** How the owner chooses, in their own words. The law wants everyone to see it before they apply. */
export function Rules({ rules }: { rules: HomeRules }) {
  const { fee, income, rentalHistory, credit, criminal } = rules;
  const points: [string, string][] = [
    [t`Income`, income],
    [t`Rental history`, rentalHistory],
    [t`Credit history`, credit],
    [t`Criminal history`, criminal],
    [t`Your answers`, t`They have to be true and complete.`],
    [
      t`What it costs to apply`,
      isNone(fee) ? t`Nothing.` : t`${wholeAmount(fee)}. ${rules.landlord} tells you how to pay it.`,
    ],
  ];
  return (
    <div className="applicant-rules">
      <p>{tx`${rules.landlord} looks at these things for everyone who applies, and can say no because of any one of them.`}</p>
      <dl className="facts">
        {points.map(([label, words]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{words}</dd>
          </div>
        ))}
      </dl>
      <p className="soft">{say(FAIR_HOUSING)}</p>
    </div>
  );
}

interface WhoAndWhenProps {
  group: TypedGroup;
  onGroup: (group: TypedGroup) => void;
}

function WhoAndWhen({ group, onGroup }: WhoAndWhenProps) {
  const { others } = group;
  const nameThem = (key: string, name: string) =>
    onGroup({ ...group, others: others.map((one) => (one.key === key ? { ...one, name } : one)) });
  return (
    <Section title={t`Who would live there`}>
      <div className="form">
        {others.map(({ key, name }) => (
          <div key={key} className="applicant-other">
            <Field label={t`Another adult`} hint={t`They fill in their own part. You get a link to pass on.`}>
              {(ids) => (
                <input
                  {...ids}
                  required
                  maxLength={100}
                  autoComplete="off"
                  placeholder={t`First and last name`}
                  value={name}
                  onChange={(event) => nameThem(key, event.target.value)}
                />
              )}
            </Field>
            <button
              type="button"
              className="text-button"
              onClick={() => onGroup({ ...group, others: others.filter((one) => one.key !== key) })}
            >
              {t`Take them off`}
            </button>
          </div>
        ))}
        {others.length < MOST_ADULTS - 1 && (
          <div>
            <button
              type="button"
              className="button quiet"
              onClick={() =>
                onGroup({ ...group, others: [...others, { key: crypto.randomUUID(), name: '' }] })
              }
            >
              {t`Add another adult`}
            </button>
          </div>
        )}
        <div className="applicant-row">
          <Field label={t`How many people in all?`} hint={t`With you, and with children.`}>
            {(ids) => (
              <input
                {...ids}
                required
                type="number"
                inputMode="numeric"
                min={others.length + 1}
                max={MOST_PEOPLE}
                value={group.people}
                onChange={(event) => onGroup({ ...group, people: event.target.value })}
              />
            )}
          </Field>
          <Field label={t`When would you like to move in?`} hint={t`Leave it empty if any day works.`}>
            {(ids) => (
              <input
                {...ids}
                type="date"
                value={group.moveInOn}
                onChange={(event) => onGroup({ ...group, moveInOn: event.target.value })}
              />
            )}
          </Field>
        </div>
        <Field
          label={t`Pets`}
          hint={t`What kind, and how big. An animal that helps with a disability isn’t a pet, so you don’t have to list it here.`}
        >
          {(ids) => (
            <input
              {...ids}
              maxLength={300}
              autoComplete="off"
              value={group.pets}
              onChange={(event) => onGroup({ ...group, pets: event.target.value })}
            />
          )}
        </Field>
      </div>
    </Section>
  );
}
