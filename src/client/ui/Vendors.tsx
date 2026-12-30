import { type FormEvent, type ReactNode, useState } from 'react';
import type { Vendor } from '../../shared/repairs.ts';
import { t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { vendorThing } from '../pictures.ts';
import { phoneLink } from '../repairs.ts';
import { Confirm } from './Confirm.tsx';
import { DrawnRow, DrawnRows } from './DrawnRow.tsx';
import { Field, Problem } from './Field.tsx';
import { RoundTool } from './RoundTool.tsx';
import { Section } from './Section.tsx';
import { Thing } from './Thing.tsx';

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
      <DrawnRows>
        {vendors?.map((vendor) => (
          <VendorRow
            key={vendor.id}
            vendor={vendor}
            onEdit={canWrite && open !== vendor.id ? () => setOpen(vendor.id) : null}
          >
            {open === vendor.id && <VendorForm clusterId={clusterId} vendor={vendor} onClose={close} />}
          </VendorRow>
        ))}
      </DrawnRows>
    </Section>
  );
}

interface VendorRowProps {
  vendor: Vendor;
  onEdit: (() => void) | null;
  /** The form, while it's open. */
  children: ReactNode;
}

function VendorRow({ vendor, onEdit, children }: VendorRowProps) {
  const { name, trade, phone, email, notes } = vendor;
  return (
    <DrawnRow
      picture={<Thing name={vendorThing(vendor)} />}
      name={name}
      about={[trade, notes].filter(Boolean).join(t`. `)}
      beside="side"
      side={
        <>
          {phone && <RoundTool icon="phone" label={t`Call ${name}, ${phone}`} href={phoneLink(phone)} />}
          {email && <RoundTool icon="email" label={t`Email ${name}`} href={`mailto:${email}`} />}
          {onEdit && <RoundTool icon="edit" label={t`Edit ${name}`} onClick={onEdit} />}
        </>
      }
    >
      {children}
    </DrawnRow>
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
