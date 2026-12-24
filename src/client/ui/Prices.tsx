import { useState } from 'react';
import { dollars } from '../../shared/money.ts';
import { FEWEST_LANDLORDS, JOBS, type JobId, type PriceAnswer } from '../../shared/repairs.ts';
import { t } from '../../shared/translate.ts';
import { useAccount } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { rangeWords } from '../repairs.ts';
import { tx } from '../rich.tsx';
import { Field, Problem } from './Field.tsx';
import { JobSelect } from './RepairForm.tsx';
import { Section } from './Section.tsx';

/** What landlords nearby paid, for those who help each other out. */
export function Prices({ zip: usualZip }: { zip: string }) {
  const [job, setJob] = useState<JobId | ''>('');
  const [zip, setZip] = useState(usualZip.slice(0, 5));
  const { data, error } = useRead('look_up_price', job && /^\d{5}$/.test(zip) ? { job, zip } : null);
  return (
    <Section id="prices" title={t`What it should cost`}>
      <p>{t`Pick a kind of work to see what other landlords near a ZIP code paid in the last two years.`}</p>
      <div className="inline-form">
        <Field label={t`Kind of work`}>
          {({ id }) => <JobSelect id={id} value={job} onChange={setJob} />}
        </Field>
        <Field label={t`ZIP code`}>
          {(ids) => (
            <input
              {...ids}
              inputMode="numeric"
              maxLength={5}
              autoComplete="off"
              value={zip}
              onChange={(event) => setZip(event.target.value)}
            />
          )}
        </Field>
      </div>
      <Problem error={error} />
      <div aria-live="polite">{data && <Answer answer={data} />}</div>
      <SharingChoice />
    </Section>
  );
}

function Answer({ answer: { job, area, range } }: { answer: PriceAnswer }) {
  if (!range) {
    return (
      <p className="nothing">{tx`Not enough to go on yet. An answer takes ${FEWEST_LANDLORDS} other landlords around ${area}, so that nobody can tell who paid what.`}</p>
    );
  }
  return (
    <div className="price">
      <p className="amounts">{rangeWords(range)}</p>
      <p className="soft">
        {tx`${JOBS[job].label}, where ZIP codes start with ${area}. Half of the landlords paid in this range, and the middle was ${dollars(range.typical).replace(/\.00$/, '')}.`}
      </p>
    </div>
  );
}

function SharingChoice() {
  const { isSharingPrices } = useAccount();
  const share = useAction((isSharing: boolean) => op('set_price_sharing', { isSharing }));
  return (
    <div className="after">
      <label className="check">
        <input
          type="checkbox"
          checked={isSharingPrices}
          disabled={share.isBusy}
          onChange={(event) => share.run(event.target.checked)}
        />
        {t`Count what my repairs cost, without my name`}
      </label>
      <p className="hint">{tx`Other landlords only ever see a range from ${FEWEST_LANDLORDS} or more of you. Never your name, your address, or what one job cost. Untick it, and yours stop counting right away.`}</p>
      <Problem error={share.error} />
    </div>
  );
}
