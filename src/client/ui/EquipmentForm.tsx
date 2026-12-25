import { type FormEvent, useEffect, useRef, useState } from 'react';
import {
  EQUIPMENT_KIND_IDS,
  EQUIPMENT_KINDS,
  type Equipment,
  type EquipmentKind,
  equipmentName,
  type LabelField,
  type LabelRead,
} from '../../shared/equipment.ts';
import type { FileRecord, Property } from '../../shared/records.ts';
import { known, t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { refresh, useAction, useRead } from '../data.ts';
import { upload } from '../uploads.ts';
import { Confirm } from './Confirm.tsx';
import { Field, Problem } from './Field.tsx';
import { ACCEPTED_PHOTOS, FilePicker } from './FilePicker.tsx';
import { fileUrl } from './FileThumb.tsx';
import { UnitSelect } from './UnitSelect.tsx';

interface EquipmentFormProps {
  property: Property;
  /** Leave out to add one. */
  equipment?: Equipment;
  onClose: () => void;
}

const TEXT_FIELDS = [
  'name',
  'brand',
  'model',
  'serial',
  'madeOn',
  'installedOn',
  'warrantyUntil',
  'notes',
] as const;

type Draft = Record<(typeof TEXT_FIELDS)[number], string> & {
  kind: EquipmentKind | '';
  unitId: string | null;
};

const draftOf = (one: Equipment | undefined): Draft => ({
  kind: one?.kind ?? '',
  unitId: one?.unitId ?? null,
  ...(Object.fromEntries(TEXT_FIELDS.map((field) => [field, one?.[field] ?? ''])) as Record<
    (typeof TEXT_FIELDS)[number],
    string
  >),
});

/** What the label says goes where nobody typed anything. */
const fillIn = (draft: Draft, { kind, brand, model, serial, madeOn }: LabelRead): Draft => ({
  ...draft,
  kind: draft.kind || (kind ?? ''),
  brand: draft.brand || (brand ?? ''),
  model: draft.model || (model ?? ''),
  serial: draft.serial || (serial ?? ''),
  madeOn: draft.madeOn || (madeOn ?? ''),
});

const later = async (): Promise<void> => {};

/** A photo goes up as soon as it's taken. When the form closes without a save, in whatever way, it goes again. */
function useOnlyIfSaved(): {
  replace: (photoId: string) => boolean;
  through: (save: () => Promise<unknown>) => Promise<void>;
} {
  const unsaved = useRef<string | null>(null);
  const isClosed = useRef(false);
  const drop = (fileId: string | null) => {
    if (fileId) op('delete_file', { fileId }).then(refresh, console.error);
  };
  useEffect(() => {
    isClosed.current = false;
    return () => {
      isClosed.current = true;
      drop(unsaved.current);
      unsaved.current = null;
    };
  }, []);
  return {
    /** False when the form closed while the photo was on its way. */
    replace(photoId) {
      drop(isClosed.current ? photoId : unsaved.current);
      if (!isClosed.current) unsaved.current = photoId;
      return !isClosed.current;
    },
    /** Whatever happens to the form meanwhile, the photo stays unless the save fails. */
    async through(save) {
      const photoId = unsaved.current;
      unsaved.current = null;
      try {
        await save();
      } catch (error) {
        if (isClosed.current) drop(photoId);
        else unsaved.current = photoId;
        throw error;
      }
    },
  };
}

export function EquipmentForm({ property, equipment, onClose }: EquipmentFormProps) {
  const { id: propertyId, clusterId, units } = property;
  const [draft, setDraft] = useState(() => draftOf(equipment));
  const [photoId, setPhotoId] = useState(equipment?.photoId ?? null);
  const keep = useOnlyIfSaved();
  const [read, setRead] = useState<LabelRead | null>(null);
  const { data } = useRead('get_receipt_reading');
  const reading = data?.reading;
  const change = (part: Partial<Draft>) => setDraft((now) => ({ ...now, ...part }));

  const readLabel = async (fileId: string) => {
    const found = await op<LabelRead>('read_label', { fileId });
    setRead(found);
    setDraft((now) => fillIn(now, found));
  };
  const take = useAction(async (file: File) => {
    const { id }: FileRecord = await upload(file, { clusterId, propertyId, kind: 'photo' });
    if (!keep.replace(id)) return;
    setPhotoId(id);
    setRead(null);
    if (reading?.isOn) await readLabel(id);
  }, later);
  const turnOn = useAction(async () => {
    await op('set_receipt_reading', { isOn: true });
    if (photoId) await readLabel(photoId);
  });
  const save = useAction(async () => {
    const fields = {
      kind: draft.kind,
      unitId: draft.unitId,
      photoId,
      ...Object.fromEntries(TEXT_FIELDS.map((field) => [field, draft[field].trim() || null])),
    };
    await keep.through(() =>
      equipment
        ? op('update_equipment', { equipmentId: equipment.id, ...fields })
        : op('create_equipment', { propertyId, ...fields }),
    );
    onClose();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };

  const isUnsure = (field: LabelField) =>
    read?.unsure.includes(field) === true && draft[field] === read[field];
  const marked = (field: LabelField) => ({
    className: isUnsure(field) ? 'doubtful' : '',
    ...(isUnsure(field) && { hint: t`Check this` }),
  });
  const typed = (field: (typeof TEXT_FIELDS)[number]) => ({
    maxLength: 100,
    autoComplete: 'off',
    value: draft[field],
    onChange: (event: { target: { value: string } }) => change({ [field]: event.target.value }),
  });

  return (
    <form className="inline-form narrow" onSubmit={submit}>
      <div className="wide label-photo">
        {photoId && (
          <a href={fileUrl(photoId)} target="_blank" rel="noreferrer">
            <img className="thumb" src={fileUrl(photoId)} alt={t`The label`} />
          </a>
        )}
        <div>
          <FilePicker
            className="button quiet"
            isBusy={take.isBusy}
            accept={ACCEPTED_PHOTOS}
            onPick={([file]) => file && take.run(file)}
          >
            {photoId ? t`Take another photo` : t`Take a photo of the label`}
          </FilePicker>
          <p className="hint" role="status">
            {labelNote({ isReading: take.isBusy || turnOn.isBusy, isOn: reading?.isOn === true, read })}
          </p>
          {reading && !reading.isOn && (
            <button
              type="button"
              className="text-button"
              disabled={turnOn.isBusy || take.isBusy}
              onClick={() => turnOn.run()}
            >{t`Read labels and receipts for me`}</button>
          )}
          <Problem error={take.error ?? turnOn.error} />
        </div>
      </div>
      <Field label={t`What is it?`} {...marked('kind')}>
        {(ids) => (
          <select
            {...ids}
            required
            value={draft.kind}
            onChange={(event) => change({ kind: event.target.value as EquipmentKind })}
          >
            <option value="" disabled>{t`Choose one`}</option>
            {EQUIPMENT_KIND_IDS.map((kind) => (
              <option key={kind} value={kind}>
                {known(EQUIPMENT_KINDS[kind].label)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <UnitSelect
        units={units}
        value={draft.unitId}
        onChange={(unitId) => change({ unitId })}
        whole={t`The whole place`}
      />
      <Field label={t`Your name for it`}>
        {(ids) => (
          <input
            {...ids}
            {...typed('name')}
            maxLength={80}
            required={draft.kind === 'other'}
            placeholder={t`Garage fridge`}
          />
        )}
      </Field>
      <Field label={t`Brand`} {...marked('brand')}>
        {(ids) => <input {...ids} {...typed('brand')} />}
      </Field>
      <Field label={t`Model number`} {...marked('model')}>
        {(ids) => <input {...ids} {...typed('model')} />}
      </Field>
      <Field label={t`Serial number`} {...marked('serial')}>
        {(ids) => <input {...ids} {...typed('serial')} />}
      </Field>
      <Field
        label={t`Year it was made`}
        hint={
          read?.problem === null && read.madeOn === null
            ? t`It isn’t on the label. The maker can tell you from the serial number.`
            : t`With the month, if you know it: 2014-06.`
        }
        {...marked('madeOn')}
      >
        {(ids) => (
          <input
            {...ids}
            {...typed('madeOn')}
            pattern="(19|20)\d\d(-(0[1-9]|1[0-2]))?"
            title={t`Such as 2014 or 2014-06`}
          />
        )}
      </Field>
      <Field label={t`Installed on`}>
        {(ids) => <input {...ids} {...typed('installedOn')} type="date" />}
      </Field>
      <Field label={t`Warranty until`}>
        {(ids) => <input {...ids} {...typed('warrantyUntil')} type="date" />}
      </Field>
      <Field label={t`Anything else to know`} className="wide">
        {(ids) => (
          <textarea
            {...ids}
            maxLength={5000}
            value={draft.notes}
            onChange={(event) => change({ notes: event.target.value })}
          />
        )}
      </Field>
      <div className="form-actions">
        <button type="submit" className="button" disabled={save.isBusy || take.isBusy}>
          {save.isBusy ? t`Saving…` : equipment ? t`Save` : t`Add it`}
        </button>
        <button
          type="button"
          className="text-button"
          disabled={save.isBusy}
          onClick={onClose}
        >{t`Cancel`}</button>
        {equipment && (
          <Confirm
            label={t`Delete`}
            isQuiet
            question={t`Delete “${known(equipmentName(equipment))}”?`}
            yes={t`Delete it`}
            onYes={() => op('delete_equipment', { equipmentId: equipment.id })}
          >{t`It goes from the house book, with the photo of its label.`}</Confirm>
        )}
      </div>
      <Problem error={save.error} />
    </form>
  );
}

interface LabelNote {
  isReading: boolean;
  isOn: boolean;
  read: LabelRead | null;
}

function labelNote({ isReading, isOn, read }: LabelNote): string {
  if (isReading) return isOn ? t`Reading the label…` : t`Saving the photo…`;
  if (read?.problem) return t`ypuf couldn’t make this one out, so type it in yourself.`;
  if (read) return t`Filled in from the label. Look it over, then save it.`;
  return isOn
    ? t`Claude reads it and fills this in. You look it over.`
    : t`ypuf can read it for you. That sends the photo to Claude, an AI made by Anthropic, which doesn’t train on it.`;
}
