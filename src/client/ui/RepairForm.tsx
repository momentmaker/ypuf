import { type FormEvent, useState } from 'react';
import type { Property } from '../../shared/records.ts';
import { JOB_IDS, JOBS, type JobId, type Repair, URGENCIES, type Urgency } from '../../shared/repairs.ts';
import { t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction } from '../data.ts';
import { nameOf } from '../properties.ts';
import { URGENCY_WORDS } from '../repairs.ts';
import { Field, Problem } from './Field.tsx';
import { UnitSelect } from './UnitSelect.tsx';

interface RepairFormProps {
  /** Where it could be. */
  properties: Property[];
  /** Leave out to add one. */
  repair?: Repair;
  onSaved: (repairId: string) => void;
  onClose: () => void;
}

const orNull = (typed: string) => typed.trim() || null;

export function RepairForm({ properties, repair, onSaved, onClose }: RepairFormProps) {
  const [propertyId, setPropertyId] = useState(
    repair?.propertyId ?? (properties.length === 1 ? (properties[0]?.id ?? '') : ''),
  );
  const [unitId, setUnitId] = useState(repair?.unitId ?? null);
  const [title, setTitle] = useState(repair?.title ?? '');
  const [details, setDetails] = useState(repair?.details ?? '');
  const [job, setJob] = useState<JobId | ''>(repair?.job ?? '');
  const [urgency, setUrgency] = useState<Urgency>(repair?.urgency ?? 'normal');
  const [reportedBy, setReportedBy] = useState(repair?.reportedBy ?? '');
  const [reportedContact, setReportedContact] = useState(repair?.reportedContact ?? '');
  const property = properties.find(({ id }) => id === propertyId);
  const save = useAction(async () => {
    const fields = {
      title,
      details: orNull(details),
      job: job || null,
      urgency,
      unitId,
      reportedBy: orNull(reportedBy),
      reportedContact: orNull(reportedContact),
    };
    const { id } = repair
      ? await op('update_repair', { repairId: repair.id, ...fields })
      : await op('create_repair', { propertyId, ...fields });
    onSaved(id);
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  return (
    <form className="inline-form narrow" onSubmit={submit}>
      <Field label={t`What’s wrong?`} className="wide">
        {(ids) => (
          <input
            {...ids}
            required
            maxLength={200}
            autoComplete="off"
            placeholder={t`Kitchen sink leaks`}
            value={title}
            // biome-ignore lint/a11y/noAutofocus: the person just opened this form
            autoFocus
            onChange={(event) => setTitle(event.target.value)}
          />
        )}
      </Field>
      {!repair && properties.length > 1 && (
        <Field label={t`Where?`}>
          {(ids) => (
            <select
              {...ids}
              required
              value={propertyId}
              onChange={(event) => {
                setPropertyId(event.target.value);
                setUnitId(null);
              }}
            >
              <option value="" disabled>{t`Choose one`}</option>
              {properties.map((one) => (
                <option key={one.id} value={one.id}>
                  {nameOf(one)}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {property && (
        <UnitSelect units={property.units} value={unitId} onChange={setUnitId} whole={t`The whole place`} />
      )}
      <Field label={t`How soon?`}>
        {(ids) => (
          <select {...ids} value={urgency} onChange={(event) => setUrgency(event.target.value as Urgency)}>
            {URGENCIES.map((one) => (
              <option key={one} value={one}>
                {URGENCY_WORDS[one]}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={t`Kind of work`}>
        {({ id }) => <JobSelect id={id} value={job} onChange={setJob} none={t`Not sure yet`} />}
      </Field>
      <Field label={t`Anything else to know`} className="wide">
        {(ids) => (
          <textarea
            {...ids}
            maxLength={5000}
            value={details}
            onChange={(event) => setDetails(event.target.value)}
          />
        )}
      </Field>
      <Field label={t`Who told you?`}>
        {(ids) => (
          <input
            {...ids}
            maxLength={100}
            autoComplete="off"
            value={reportedBy}
            onChange={(event) => setReportedBy(event.target.value)}
          />
        )}
      </Field>
      <Field label={t`Their phone or email`}>
        {(ids) => (
          <input
            {...ids}
            maxLength={200}
            autoComplete="off"
            value={reportedContact}
            onChange={(event) => setReportedContact(event.target.value)}
          />
        )}
      </Field>
      <div className="form-actions">
        <button type="submit" className="button" disabled={save.isBusy}>
          {save.isBusy ? t`Saving…` : repair ? t`Save` : t`Add it`}
        </button>
        <button type="button" className="text-button" onClick={onClose}>{t`Cancel`}</button>
      </div>
      <Problem error={save.error} />
    </form>
  );
}

interface JobSelectProps {
  id: string;
  value: JobId | '';
  onChange: (job: JobId | '') => void;
  /** What choosing nothing means. Leave out when a kind has to be chosen. */
  none?: string;
}

export function JobSelect({ id, value, onChange, none }: JobSelectProps) {
  return (
    <select id={id} value={value} onChange={(event) => onChange(event.target.value as JobId | '')}>
      <option value="" disabled={none === undefined}>
        {none ?? t`Choose one`}
      </option>
      {JOB_IDS.map((job) => (
        <option key={job} value={job}>
          {JOBS[job].label}
        </option>
      ))}
    </select>
  );
}
