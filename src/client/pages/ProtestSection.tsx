import { type FormEvent, type ReactNode, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { readAmount, wholeAmount } from '../../shared/format.ts';
import type { PropertyTaxes, Protest, Season, TaxCase } from '../../shared/taxes.ts';
import { t } from '../../shared/translate.ts';
import { useRole } from '../account.tsx';
import { ApiError, type Input, op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { protestWords, seasonWords, thisYearsProtest } from '../tax-words.ts';
import { Field, Problem } from '../ui/Field.tsx';
import { Section } from '../ui/Section.tsx';

interface ProtestSectionProps {
  taxes: PropertyTaxes;
  taxCase: TaxCase;
  today: string;
}

type OpenForm = 'notice' | 'hearing' | 'result' | null;

function amountOrNull(typed: string): string | null {
  if (typed.trim() === '') return null;
  const amount = readAmount(typed);
  if (amount === null) throw new ApiError('invalid_input', t`Write the value like 412,000.`);
  return amount;
}

/** Where this year's protest is, and the next thing to do about it. */
export function ProtestSection({ taxes, taxCase, today }: ProtestSectionProps) {
  const { propertyId, clusterId, season } = taxes;
  const { canWrite } = useRole(clusterId);
  const navigate = useNavigate();
  const { data: overview } = useRead('list_tax_cases', { clusterId, today });
  const [form, setForm] = useState<OpenForm>(null);
  const protest = thisYearsProtest(taxes);
  const packetPath = `/taxes/${propertyId}/packet`;

  const change = useAction(async (read: () => Input) => {
    const fields = read();
    if (protest) await op('update_protest', { protestId: protest.id, ...fields });
    else {
      const { id } = await op('start_protest', { propertyId, taxYear: taxCase.home.taxYear });
      if (Object.keys(fields).length > 0) await op('update_protest', { protestId: id, ...fields });
    }
    setForm(null);
  });
  if (!season) return null;
  const hasPacket = taxCase.verdict === 'protest' || taxCase.verdict === 'small';
  const isWaiting = protest?.status === 'filed' || protest?.status === 'hearing';

  return (
    <Section title={t`Your ${season.taxYear} protest`}>
      <p>{sayWhereItStands(protest, taxCase, season, today)}</p>
      {!isWaiting && protest?.status !== 'decided' && (
        <p className={season.isOpen ? '' : 'soft'}>
          {overview && seasonWords(season, overview.nextSeason, today)}
        </p>
      )}
      <Problem error={change.error} />
      <div className="form-actions after">
        {hasPacket && !protest && season.isOpen && canWrite && (
          <button
            type="button"
            className="button"
            disabled={change.isBusy}
            onClick={async () => {
              if (await change.run(() => ({}))) navigate(packetPath);
            }}
          >
            {change.isBusy ? t`One moment…` : t`Get my packet`}
          </button>
        )}
        {hasPacket && (protest || !season.isOpen || !canWrite) && protest?.status !== 'decided' && (
          <Link to={packetPath} className={`button ${protest?.status === 'prepared' ? '' : 'quiet'}`}>
            {season.isOpen || protest ? t`See the packet` : t`See what a packet looks like`}
          </Link>
        )}
        {canWrite && protest?.status === 'prepared' && (
          <button
            type="button"
            className="button quiet"
            disabled={change.isBusy}
            onClick={() => change.run(() => ({ status: 'filed', filedOn: today }))}
          >{t`I sent it`}</button>
        )}
        {canWrite && isWaiting && (
          <>
            <button type="button" className="text-button" onClick={() => setForm('hearing')}>
              {protest.hearingAt ? t`Change the hearing` : t`Add the hearing`}
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => setForm('result')}
            >{t`It’s settled`}</button>
          </>
        )}
        {canWrite && protest?.status === 'decided' && (
          <button
            type="button"
            className="text-button"
            onClick={() => setForm('result')}
          >{t`Change the result`}</button>
        )}
        {canWrite && protest?.status === 'dropped' && (
          <button
            type="button"
            className="text-button"
            onClick={() => change.run(() => ({ status: 'prepared' }))}
          >{t`Pick it up again`}</button>
        )}
        {canWrite && season.isOpen && (!protest || protest.status === 'prepared') && (
          <>
            <button
              type="button"
              className="text-button"
              onClick={() => setForm('notice')}
            >{t`My notice says something else`}</button>
            {hasPacket && (
              <button
                type="button"
                className="text-button quiet"
                disabled={change.isBusy}
                onClick={() => change.run(() => ({ status: 'dropped' }))}
              >{t`Not this year`}</button>
            )}
          </>
        )}
      </div>
      {form === 'notice' && <NoticeForm protest={protest} change={change} onClose={() => setForm(null)} />}
      {form === 'hearing' && <HearingForm protest={protest} change={change} onClose={() => setForm(null)} />}
      {form === 'result' && <ResultForm protest={protest} change={change} onClose={() => setForm(null)} />}
      <OtherYears protests={taxes.protests} thisYear={season.taxYear} today={today} />
    </Section>
  );
}

function sayWhereItStands(protest: Protest | null, taxCase: TaxCase, season: Season, today: string): string {
  if (!protest && !season.isOpen && taxCase.verdict === 'protest') {
    return t`This one was worth protesting. We’ll look again as soon as the new values are out.`;
  }
  if (!protest) {
    return {
      protest: t`You have a case. The packet has everything in it: the letter to sign, and every home with the math.`,
      small: t`There’s a packet if you want one, but it’s hardly worth your afternoon.`,
      capped: t`Nothing to do this year. The cap is already doing the work.`,
      fair: t`Nothing to do. If the home needs big repairs, or you just bought it for less, that’s another reason to protest, and this page can’t judge it.`,
      unknown: t`We can’t make this case for you. If you just bought it for less, or it needs big repairs, you can still protest over that.`,
    }[taxCase.verdict];
  }
  const words = `${protestWords(protest, today)}.`;
  switch (protest.status) {
    case 'filed':
      return t`${words} Next comes an offer, or a letter with a hearing date. Write it down here when it does.`;
    case 'hearing':
      return t`${words} Bring the packet on paper, and don’t miss it. In Williamson County in 2026, about 1 in 4 owners didn’t show up, and almost none of them got anything.`;
    default:
      return words;
  }
}

function OtherYears({ protests, thisYear, today }: { protests: Protest[]; thisYear: number; today: string }) {
  const others = protests.filter(({ taxYear }) => taxYear !== thisYear);
  if (others.length === 0) return null;
  return (
    <ul className="rows after">
      {others.map((protest) => (
        <li key={protest.id} className="row">
          <span className="grow">
            <span className="name">{protest.taxYear}</span>
          </span>
          <span className="soft">{protestWords(protest, today)}</span>
        </li>
      ))}
    </ul>
  );
}

interface FormProps {
  protest: Protest | null;
  change: { run: (read: () => Input) => Promise<boolean>; isBusy: boolean };
  onClose: () => void;
}

function InlineForm({
  children,
  fields,
  change,
  onClose,
}: Pick<FormProps, 'change' | 'onClose'> & { children: ReactNode; fields: () => Input }) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void change.run(fields);
  };
  return (
    <form className="inline-form" onSubmit={submit}>
      {children}
      <div className="form-actions">
        <button type="submit" className="button" disabled={change.isBusy}>
          {change.isBusy ? t`Saving…` : t`Save`}
        </button>
        <button type="button" className="text-button" onClick={onClose}>{t`Cancel`}</button>
      </div>
    </form>
  );
}

function NoticeForm({ protest, change, onClose }: FormProps) {
  const [noticeDate, setNoticeDate] = useState(protest?.noticeDate ?? '');
  const [value, setValue] = useState(protest?.noticeValue ? wholeAmount(protest.noticeValue) : '');
  const [asking, setAsking] = useState(protest?.opinionValue ? wholeAmount(protest.opinionValue) : '');
  const fields = () => ({
    noticeDate: noticeDate || null,
    noticeValue: amountOrNull(value),
    opinionValue: amountOrNull(asking),
  });
  return (
    <InlineForm fields={fields} change={change} onClose={onClose}>
      <Field label={t`Date on the notice`} hint={t`A late notice gives you more time.`}>
        {(ids) => (
          <input
            {...ids}
            type="date"
            value={noticeDate}
            onChange={(event) => setNoticeDate(event.target.value)}
          />
        )}
      </Field>
      <Field label={t`Market value on it`}>
        {(ids) => (
          <input
            {...ids}
            inputMode="decimal"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        )}
      </Field>
      <Field label={t`What you’ll ask for`} hint={t`Empty asks for what similar homes say.`}>
        {(ids) => (
          <input
            {...ids}
            inputMode="decimal"
            value={asking}
            onChange={(event) => setAsking(event.target.value)}
          />
        )}
      </Field>
    </InlineForm>
  );
}

function HearingForm({ protest, change, onClose }: FormProps) {
  const [day = '', time = ''] = protest?.hearingAt?.split('T') ?? [];
  const [date, setDate] = useState(day);
  const [hour, setHour] = useState(time);
  return (
    <InlineForm
      fields={() => ({ status: 'hearing', hearingAt: `${date}T${hour}` })}
      change={change}
      onClose={onClose}
    >
      <Field label={t`Day of the hearing`}>
        {(ids) => (
          <input
            {...ids}
            type="date"
            required
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        )}
      </Field>
      <Field label={t`Time`}>
        {(ids) => (
          <input
            {...ids}
            type="time"
            required
            value={hour}
            onChange={(event) => setHour(event.target.value)}
          />
        )}
      </Field>
    </InlineForm>
  );
}

function ResultForm({ protest, change, onClose }: FormProps) {
  const [value, setValue] = useState(protest?.resultValue ? wholeAmount(protest.resultValue) : '');
  return (
    <InlineForm
      fields={() => ({ status: 'decided', resultValue: amountOrNull(value) })}
      change={change}
      onClose={onClose}
    >
      <Field label={t`The value they settled on`} hint={t`Even if it didn’t change.`}>
        {(ids) => (
          <input
            {...ids}
            required
            inputMode="decimal"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        )}
      </Field>
    </InlineForm>
  );
}
