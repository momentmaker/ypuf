import { type FormEvent, type ReactNode, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { unitWords } from '../../shared/buildings.ts';
import type { CategoryId } from '../../shared/categories.ts';
import type { RepairDetail } from '../../shared/equipment.ts';
import { localDate } from '../../shared/format.ts';
import { dollars } from '../../shared/money.ts';
import type { PropertyWithOwners } from '../../shared/records.ts';
import { FEWEST_LANDLORDS, JOBS, type Repair } from '../../shared/repairs.ts';
import { known, t } from '../../shared/translate.ts';
import { useRole } from '../account.tsx';
import { op } from '../api.ts';
import { amountOrNull } from '../bills.ts';
import { useAction, useRead } from '../data.ts';
import { expensesPath } from '../links.ts';
import { houseOf, nameOf } from '../properties.ts';
import { AT_DONE, AT_VISIT, URGENCY_WORDS, verdictWords } from '../repairs.ts';
import { tx } from '../rich.tsx';
import { CameraOrFile } from '../ui/CameraOrFile.tsx';
import { Confirm } from '../ui/Confirm.tsx';
import { DrawnRow, DrawnRows } from '../ui/DrawnRow.tsx';
import { CategorySelect } from '../ui/ExpenseInputs.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { FileSection } from '../ui/FileSection.tsx';
import { FileThumb, fileUrl } from '../ui/FileThumb.tsx';
import { RepairForm } from '../ui/RepairForm.tsx';
import { RoadThere, Stops } from '../ui/RepairRoad.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { TellTenant } from '../ui/TellTenant.tsx';
import { Thing } from '../ui/Thing.tsx';
import { ThingsToFix } from '../ui/ThingsToFix.tsx';
import { StillHere, useReceiptsFor } from '../ui/WaitingReceipts.tsx';
import { kindOf } from '../uploads.ts';
import { Failed } from './Failed.tsx';

const REPAIRS = { to: '/repairs', label: t`Repairs` };

export function RepairPage() {
  const { repairId = '' } = useParams();
  const { data: repair, error, reload } = useRead('get_repair', { repairId });
  const { data: property } = useRead('get_property', repair ? { propertyId: repair.propertyId } : null);
  if (repair && property) return <Details key={repairId} repair={repair} property={property} />;
  if (error) return <Failed error={error} onRetry={reload} />;
  return (
    <Page title={t`Repair`} back={REPAIRS}>
      {null}
    </Page>
  );
}

interface PartProps {
  repair: RepairDetail;
  property: PropertyWithOwners;
  today: string;
  canWrite: boolean;
}

type OpenForm = typeof AT_VISIT | typeof AT_DONE | null;

function Details({ repair, property }: Pick<PartProps, 'repair' | 'property'>) {
  const { canWrite } = useRole(repair.clusterId);
  const navigate = useNavigate();
  const { hash } = useLocation();
  const [open, setOpen] = useState<OpenForm>(
    ([AT_VISIT, AT_DONE] as const).find((part) => canWrite && hash === `#${part}`) ?? null,
  );
  const close = () => setOpen(null);
  const today = localDate(new Date());
  const part = { repair, property, today, canWrite };
  const place = repair.unit === null ? nameOf(property) : `${unitWords(repair.unit)}, ${nameOf(property)}`;
  const isDone = repair.status === 'done';
  return (
    <Page
      title={known(repair.title)}
      subtitle={<Link to={`/properties/${property.id}#repairs`}>{place}</Link>}
      back={REPAIRS}
      scene={<RoadThere {...part} house={houseOf(property)} />}
    >
      <Stops {...part} open={isDone ? null : open} onOpen={setOpen} />
      {open === AT_VISIT && !isDone && <VisitForm repair={repair} onClose={close} />}
      {open === AT_DONE && !isDone && <DoneForm repair={repair} today={today} onClose={close} />}
      <div className="columns repair">
        <div>
          <About {...part} />
          <Photos {...part} />
        </div>
        <div>
          <MoneyAndPeople {...part} />
          <ThingsToFix {...part} />
        </div>
      </div>
      {canWrite && (
        <Confirm
          label={t`Delete this repair`}
          question={t`Delete “${known(repair.title)}”?`}
          yes={t`Delete it`}
          onYes={async () => {
            await op('delete_repair', { repairId: repair.id });
            navigate('/repairs', { replace: true });
          }}
        >
          {tx`Its photos go too, for good.${repair.expenseId !== null && t` What it cost stays in your expenses.`}`}
        </Confirm>
      )}
    </Page>
  );
}

function About({ repair, property, canWrite }: PartProps) {
  const [isEditing, setEditing] = useState(false);
  const { details, status, urgency, job } = repair;
  if (isEditing) {
    const close = () => setEditing(false);
    return (
      <Section title={t`What’s wrong`}>
        <RepairForm properties={[property]} repair={repair} onSaved={close} onClose={close} />
      </Section>
    );
  }
  const facts: [string, ReactNode][] = [
    [t`How soon`, status !== 'done' && URGENCY_WORDS[urgency]],
    [t`Kind of work`, job && JOBS[job].label],
  ];
  return (
    <Section
      title={t`What’s wrong`}
      action={
        canWrite && (
          <button type="button" className="text-button" onClick={() => setEditing(true)}>{t`Edit`}</button>
        )
      }
    >
      {details && <p className="told">{details}</p>}
      <dl className="facts">
        {facts
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
    </Section>
  );
}

function Photos({ repair, canWrite }: PartProps) {
  const { id: repairId, clusterId } = repair;
  const { data: files, error } = useRead('list_files', { clusterId, repairId });
  return (
    <FileSection
      title={t`Photos`}
      clusterId={clusterId}
      files={files?.toReversed()}
      error={error}
      canWrite={canWrite}
      addWords={t`Add photos`}
      about={(file) => ({ clusterId, repairId, kind: kindOf(file) })}
    >
      {repair.status === 'done' ? t`None.` : t`None yet. One picture saves the plumber a trip.`}
    </FileSection>
  );
}

/** What it costs, and who should hear about it. The road above says the rest. */
function MoneyAndPeople(props: PartProps) {
  const { repair, today, canWrite } = props;
  return (
    <Section title={repair.status === 'done' ? t`What it cost` : t`The price`}>
      <DrawnRows>
        {repair.status === 'done' ? <Paid {...props} /> : <Quote {...props} />}
        {canWrite && <TellTenant repair={repair} today={today} />}
      </DrawnRows>
      {canWrite && repair.status === 'done' && <NotFixed repair={repair} />}
    </Section>
  );
}

function Quote({ repair, property, canWrite }: PartProps) {
  const [isOpen, setOpen] = useState(false);
  const { quote } = repair;
  return (
    <DrawnRow
      picture={<Thing name="receipt" />}
      name={quote === null ? t`No quote yet` : t`Quoted ${dollars(quote)}`}
      about={quote !== null && <QuoteCheck repair={repair} zip={property.zip} quote={quote} />}
      side={
        canWrite &&
        !isOpen && (
          <button type="button" className="text-button" onClick={() => setOpen(true)}>
            {quote === null ? t`Add a quote` : t`Change`}
            {quote !== null && <span className="unseen"> {t`the quote`}</span>}
          </button>
        )
      }
    >
      {isOpen && <QuoteForm repair={repair} onClose={() => setOpen(false)} />}
    </DrawnRow>
  );
}

/** Answers "Is this fair?", and says so when nobody can know yet. */
function QuoteCheck({ repair: { job }, zip, quote }: { repair: Repair; zip: string; quote: string }) {
  const { data } = useRead('look_up_price', job && { job, zip, quote });
  if (job === null) {
    return t`Edit the kind of work, and ypuf can tell you if that’s fair.`;
  }
  if (!data) return null;
  if (!data.range || !data.verdict) {
    return tx`Can’t say if that’s fair yet. It takes ${FEWEST_LANDLORDS} other landlords nearby who shared what they paid.`;
  }
  return verdictWords(data.verdict, data.range);
}

interface FormProps {
  repair: Repair;
  onClose: () => void;
}

const SOMEONE_NEW = 'new';

function VisitForm({ repair, onClose }: FormProps) {
  const { id: repairId, clusterId } = repair;
  const { data: vendors } = useRead('list_vendors', { clusterId });
  const [vendorId, setVendorId] = useState(repair.vendorId ?? '');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [scheduledOn, setScheduledOn] = useState(repair.scheduledOn ?? '');
  const [arrival, setArrival] = useState(repair.arrival ?? '');
  const save = useAction(async () => {
    let who = vendorId || null;
    if (vendorId === SOMEONE_NEW) {
      who = (await op('create_vendor', { clusterId, name, phone: phone.trim() || null })).id;
      setVendorId(who);
    }
    await op('schedule_repair', { repairId, scheduledOn, vendorId: who, arrival: arrival.trim() || null });
    onClose();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  return (
    <form className="inline-form" onSubmit={submit}>
      <Field label={t`Who’s coming?`} className="wide">
        {(ids) => (
          <select {...ids} value={vendorId} onChange={(event) => setVendorId(event.target.value)}>
            <option value="">{t`Not saying`}</option>
            {vendors?.map((vendor) => (
              <option key={vendor.id} value={vendor.id}>
                {vendor.trade ? `${vendor.name}, ${vendor.trade.toLowerCase()}` : vendor.name}
              </option>
            ))}
            <option value={SOMEONE_NEW}>{t`Someone new…`}</option>
          </select>
        )}
      </Field>
      {vendorId === SOMEONE_NEW && (
        <>
          <Field label={t`Their name`}>
            {(ids) => (
              <input
                {...ids}
                required
                maxLength={200}
                autoComplete="off"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
          <Field label={t`Their phone`}>
            {(ids) => (
              <input
                {...ids}
                type="tel"
                maxLength={40}
                autoComplete="off"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
            )}
          </Field>
        </>
      )}
      <Field label={t`Which day?`}>
        {(ids) => (
          <input
            {...ids}
            type="date"
            required
            value={scheduledOn}
            onChange={(event) => setScheduledOn(event.target.value)}
          />
        )}
      </Field>
      <Field label={t`What time?`}>
        {(ids) => (
          <input
            {...ids}
            maxLength={100}
            autoComplete="off"
            placeholder={t`between 9 and noon`}
            value={arrival}
            onChange={(event) => setArrival(event.target.value)}
          />
        )}
      </Field>
      <FormEnd
        save={save}
        yes={t`Save`}
        onClose={onClose}
      >{t`This only writes it down. Call or text them yourself.`}</FormEnd>
    </form>
  );
}

function QuoteForm({ repair, onClose }: FormProps) {
  const [quote, setQuote] = useState(repair.quote ?? '');
  const save = useAction(async () => {
    await op('update_repair', { repairId: repair.id, quote: amountOrNull(quote) });
    onClose();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  return (
    <form className="inline-form" onSubmit={submit}>
      <Field label={t`What do they want for it?`} className="wide">
        {(ids) => (
          <input
            {...ids}
            className="amount"
            inputMode="decimal"
            placeholder="0.00"
            autoComplete="off"
            value={quote}
            // biome-ignore lint/a11y/noAutofocus: the person just opened this form
            autoFocus
            onChange={(event) => setQuote(event.target.value)}
          />
        )}
      </Field>
      <FormEnd save={save} yes={t`Save`} onClose={onClose} />
    </form>
  );
}

function DoneForm({ repair, today, onClose }: FormProps & { today: string }) {
  const [doneOn, setDoneOn] = useState(
    repair.scheduledOn !== null && repair.scheduledOn < today ? repair.scheduledOn : today,
  );
  const [cost, setCost] = useState(repair.quote ?? '');
  const [category, setCategory] = useState<CategoryId | ''>(
    repair.job ? JOBS[repair.job].category : 'repairs',
  );
  const save = useAction(async () => {
    const paid = amountOrNull(cost);
    await op('finish_repair', {
      repairId: repair.id,
      doneOn,
      ...(paid === null ? {} : { cost: paid, category }),
    });
    onClose();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  return (
    <form className="inline-form" onSubmit={submit}>
      <Field label={t`Fixed on`}>
        {(ids) => (
          <input
            {...ids}
            type="date"
            required
            max={today}
            value={doneOn}
            onChange={(event) => setDoneOn(event.target.value)}
          />
        )}
      </Field>
      <Field label={t`What it cost, if anything`}>
        {(ids) => (
          <input
            {...ids}
            className="amount"
            inputMode="decimal"
            placeholder="0.00"
            autoComplete="off"
            value={cost}
            onChange={(event) => setCost(event.target.value)}
          />
        )}
      </Field>
      {cost.trim() !== '' && (
        <Field label={t`Goes in your expenses as`} className="wide">
          {({ id }) => <CategorySelect id={id} value={category} onChange={setCategory} />}
        </Field>
      )}
      <FormEnd save={save} yes={t`Mark as done`} onClose={onClose} />
    </form>
  );
}

interface FormEndProps {
  save: { isBusy: boolean; error: Parameters<typeof Problem>[0]['error'] };
  yes: string;
  onClose: () => void;
  children?: ReactNode;
}

function FormEnd({ save, yes, onClose, children }: FormEndProps) {
  return (
    <>
      {children && <p className="hint wide">{children}</p>}
      <div className="form-actions">
        <button type="submit" className="button" disabled={save.isBusy}>
          {save.isBusy ? t`Saving…` : yes}
        </button>
        <button type="button" className="text-button" onClick={onClose}>{t`Cancel`}</button>
      </div>
      <Problem error={save.error} />
    </>
  );
}

function Paid({ repair, property, today, canWrite }: PartProps) {
  const { clusterId, cost, doneOn, expenseId } = repair;
  const year = Number((doneOn ?? today).slice(0, 4));
  return (
    <DrawnRow
      picture={<Thing name="receipt" />}
      name={
        cost === null ? (
          t`It cost nothing.`
        ) : (
          <Link to={expensesPath({ cluster: clusterId, year, property: property.id })}>{dollars(cost)}</Link>
        )
      }
      about={expenseId !== null && t`In your expenses`}
    >
      {expenseId !== null && (
        <ExpenseReceipts clusterId={clusterId} expenseId={expenseId} canWrite={canWrite} />
      )}
    </DrawnRow>
  );
}

function NotFixed({ repair: { id: repairId, cost, expenseId } }: Pick<PartProps, 'repair'>) {
  const reopen = useAction(() => op('reopen_repair', { repairId }));
  return (
    <div className="after">
      {expenseId === null ? (
        <button
          type="button"
          className="text-button"
          disabled={reopen.isBusy}
          onClick={() => reopen.run()}
        >{t`It’s not fixed after all`}</button>
      ) : (
        <Confirm
          label={t`It’s not fixed after all`}
          isQuiet
          question={t`Open it again?`}
          yes={t`Open it again`}
          no={t`It is fixed`}
          onYes={() => op('delete_expense', { expenseId })}
        >{tx`The ${cost !== null && dollars(cost)} in your expenses goes away, with its receipts. You can enter what it cost once it’s really done.`}</Confirm>
      )}
      <Problem error={reopen.error} />
    </div>
  );
}

function ExpenseReceipts({
  clusterId,
  expenseId,
  canWrite,
}: {
  clusterId: string;
  expenseId: string;
  canWrite: boolean;
}) {
  const { data: files, error } = useRead('list_files', { clusterId, expenseId });
  const { add, waiting } = useReceiptsFor(expenseId, clusterId);
  return (
    <>
      <ul className="receipts">
        {files?.map((file) => (
          <li key={file.id}>
            <a href={fileUrl(file.id)} target="_blank" rel="noreferrer">
              <FileThumb file={file} />
              {file.name}
            </a>
          </li>
        ))}
      </ul>
      {canWrite && files && (
        <div className="after camera-or-file">
          <CameraOrFile
            className="button quiet"
            camera={t`Snap a receipt`}
            saved={t`A saved receipt`}
            isBusy={add.isBusy}
            isMultiple
            onPick={add.run}
          >
            {files.length === 0 ? t`Add the receipt` : t`Add another receipt`}
          </CameraOrFile>
        </div>
      )}
      {!add.isBusy && <StillHere count={waiting} />}
      <Problem error={add.error ?? error} />
    </>
  );
}
