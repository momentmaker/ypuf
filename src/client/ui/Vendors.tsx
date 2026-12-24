import { type FormEvent, useState } from 'react';
import type { Vendor } from '../../shared/repairs.ts';
import { plural, t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { phoneLink } from '../repairs.ts';
import { Confirm } from './Confirm.tsx';
import { Field, Problem } from './Field.tsx';
import { Section } from './Section.tsx';

/** The people the owner calls, with their numbers ready to tap. */
export function Vendors({ clusterId, canWrite }: { clusterId: string; canWrite: boolean }) {
  const { data: vendors, error } = useRead('list_vendors', { clusterId });
  const [open, setOpen] = useState<string | null>(null);
  const close = () => setOpen(null);
  return (
    <Section
      id="people"
      title={t`People you call`}
      action={
        canWrite &&
        open !== 'new' && (
          <button
            type="button"
            className="text-button"
            onClick={() => setOpen('new')}
          >{t`Add someone`}</button>
        )
      }
    >
      <Problem error={error} />
      {open === 'new' && <VendorForm clusterId={clusterId} onClose={close} />}
      {vendors?.length === 0 && open !== 'new' && (
        <p className="nothing">{t`Your plumber, your electrician, whoever picks up on a Sunday.`}</p>
      )}
      <ul className="rows">
        {vendors?.map((vendor) => (
          <li key={vendor.id}>
            {open === vendor.id ? (
              <VendorForm clusterId={clusterId} vendor={vendor} onClose={close} />
            ) : (
              <VendorRow vendor={vendor} onEdit={canWrite ? () => setOpen(vendor.id) : null} />
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function VendorRow({ vendor, onEdit }: { vendor: Vendor; onEdit: (() => void) | null }) {
  const { name, trade, phone, email, notes, repairCount } = vendor;
  const about = [trade, repairCount > 0 && plural(repairCount, 'repair')].filter(Boolean).join(t`, `);
  return (
    <div className="row">
      <span className="grow">
        <span className="name">{name}</span>
        {about && <span className="soft">{about}</span>}
        {notes && <span className="soft">{notes}</span>}
      </span>
      <span className="row-actions">
        {phone && (
          <a className="text-button" href={phoneLink(phone)}>
            {phone}
          </a>
        )}
        {email && (
          <a className="text-button" href={`mailto:${email}`}>
            {phone ? t`Email` : email}
            {phone && <span className="unseen"> {name}</span>}
          </a>
        )}
        {onEdit && (
          <button
            type="button"
            className="text-button quiet"
            onClick={onEdit}
            aria-label={t`Edit ${name}`}
          >{t`Edit`}</button>
        )}
      </span>
    </div>
  );
}

interface VendorFormProps {
  clusterId: string;
  vendor?: Vendor;
  onClose: () => void;
}

function VendorForm({ clusterId, vendor, onClose }: VendorFormProps) {
  const [name, setName] = useState(vendor?.name ?? '');
  const [trade, setTrade] = useState(vendor?.trade ?? '');
  const [phone, setPhone] = useState(vendor?.phone ?? '');
  const [email, setEmail] = useState(vendor?.email ?? '');
  const [notes, setNotes] = useState(vendor?.notes ?? '');
  const save = useAction(async () => {
    const fields = {
      name,
      trade: trade.trim() || null,
      phone: phone.trim() || null,
      email: email.trim() || null,
      notes: notes.trim() || null,
    };
    if (vendor) await op('update_vendor', { vendorId: vendor.id, ...fields });
    else await op('create_vendor', { clusterId, ...fields });
    onClose();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  return (
    <form className="inline-form" onSubmit={submit}>
      <Field label={t`Name`}>
        {(ids) => (
          <input
            {...ids}
            required
            maxLength={200}
            autoComplete="off"
            value={name}
            // biome-ignore lint/a11y/noAutofocus: the person just opened this form
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
        )}
      </Field>
      <Field label={t`What they do`}>
        {(ids) => (
          <input
            {...ids}
            maxLength={60}
            autoComplete="off"
            placeholder={t`Plumber`}
            value={trade}
            onChange={(event) => setTrade(event.target.value)}
          />
        )}
      </Field>
      <Field label={t`Phone`}>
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
      <Field label={t`Email`}>
        {(ids) => (
          <input
            {...ids}
            type="email"
            maxLength={200}
            autoComplete="off"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        )}
      </Field>
      <Field label={t`Notes`} className="wide">
        {(ids) => (
          <input
            {...ids}
            maxLength={500}
            autoComplete="off"
            placeholder={t`Works weekends. Text first.`}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        )}
      </Field>
      <div className="form-actions">
        <button type="submit" className="button" disabled={save.isBusy}>
          {save.isBusy ? t`Saving…` : vendor ? t`Save` : t`Add them`}
        </button>
        <button type="button" className="text-button" onClick={onClose}>{t`Cancel`}</button>
        {vendor && (
          <Confirm
            label={t`Delete`}
            question={t`Delete ${vendor.name}?`}
            yes={t`Delete them`}
            no={t`Keep them`}
            onYes={() => op('delete_vendor', { vendorId: vendor.id })}
          >{t`Their name and number will be gone for good. The repairs and expenses stay.`}</Confirm>
        )}
      </div>
      <Problem error={save.error} />
    </form>
  );
}
