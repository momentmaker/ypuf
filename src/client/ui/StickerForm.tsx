import { type FormEvent, useState } from 'react';
import { type StickerWords, WEEKDAYS, type Weekday } from '../../shared/repairs.ts';
import { say, t } from '../../shared/translate.ts';
import { useAction } from '../data.ts';
import { Field, Problem } from './Field.tsx';

/** What is likely the same in the next unit. */
export type SameWords = Pick<
  StickerWords,
  'emergencyPhone' | 'emergencyNotes' | 'trashDay' | 'trashNotes' | 'parking' | 'howToPay'
>;

/** Leaves out the shutoffs, because a wrong one floods the floor, and the Wi-Fi, because each unit has its own. */
export function sameWords(last: StickerWords | undefined): SameWords {
  const {
    emergencyPhone = null,
    emergencyNotes = null,
    trashDay = null,
    trashNotes = null,
    parking = null,
    howToPay = null,
  } = last ?? {};
  return { emergencyPhone, emergencyNotes, trashDay, trashNotes, parking, howToPay };
}

type Typed = Record<keyof StickerWords, string>;

const toTyped = (start: Partial<StickerWords>): Typed => ({
  waterShutoff: start.waterShutoff ?? '',
  breaker: start.breaker ?? '',
  gasShutoff: start.gasShutoff ?? '',
  emergencyPhone: start.emergencyPhone ?? '',
  emergencyNotes: start.emergencyNotes ?? '',
  trashDay: start.trashDay ?? '',
  trashNotes: start.trashNotes ?? '',
  wifiName: start.wifiName ?? '',
  wifiPassword: start.wifiPassword ?? '',
  parking: start.parking ?? '',
  howToPay: start.howToPay ?? '',
});

const orNull = (typed: string) => typed.trim() || null;

const toWords = (typed: Typed): StickerWords => ({
  waterShutoff: orNull(typed.waterShutoff),
  breaker: orNull(typed.breaker),
  gasShutoff: orNull(typed.gasShutoff),
  emergencyPhone: orNull(typed.emergencyPhone),
  emergencyNotes: orNull(typed.emergencyNotes),
  trashDay: orNull(typed.trashDay) as Weekday | null,
  trashNotes: orNull(typed.trashNotes),
  wifiName: orNull(typed.wifiName),
  wifiPassword: orNull(typed.wifiPassword),
  parking: orNull(typed.parking),
  howToPay: orNull(typed.howToPay),
});

interface StickerFormProps {
  start: Partial<StickerWords>;
  yes: string;
  onSave: (words: StickerWords) => Promise<unknown>;
  onClose: () => void;
}

export function StickerForm({ start, yes, onSave, onClose }: StickerFormProps) {
  const [typed, setTyped] = useState(() => toTyped(start));
  const save = useAction(async () => {
    await onSave(toWords(typed));
    onClose();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  const change = (name: keyof Typed) => (value: string) => setTyped((now) => ({ ...now, [name]: value }));
  const line = (name: keyof Typed) => ({ value: typed[name], onChange: change(name) });
  return (
    <form className="inline-form narrow" onSubmit={submit}>
      <Field
        label={t`Where does the water shut off?`}
        hint={t`Say where it is and which way it turns, for someone who has never seen it.`}
        className="wide"
      >
        {(ids) => (
          <textarea
            {...ids}
            maxLength={300}
            placeholder={t`Under the kitchen sink, back left. Turn the red handle to the right until it stops.`}
            value={typed.waterShutoff}
            // biome-ignore lint/a11y/noAutofocus: the person just opened this form
            autoFocus
            onChange={(event) => change('waterShutoff')(event.target.value)}
          />
        )}
      </Field>
      <Line label={t`Where’s the breaker box?`} example={t`In the garage, gray door`} {...line('breaker')} />
      <Line
        label={t`Where does the gas shut off?`}
        example={t`At the meter outside, east wall`}
        {...line('gasShutoff')}
      />
      <Line label={t`Who can they call at any hour?`} type="tel" longest={40} {...line('emergencyPhone')} />
      <Line
        label={t`Anything else in an emergency?`}
        example={t`The side gate sticks. Lift it.`}
        longest={500}
        isWide
        {...line('emergencyNotes')}
      />
      <h3 className="sticker-part">{t`What they’d text you about`}</h3>
      <div className="form-row wide">
        <Field label={t`Trash day`}>
          {(ids) => (
            <select
              {...ids}
              value={typed.trashDay}
              onChange={(event) => change('trashDay')(event.target.value)}
            >
              <option value="">{t`Leave it out`}</option>
              {WEEKDAYS.map((day) => (
                <option key={day} value={day}>
                  {say(day)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Line
          label={t`More about the trash`}
          example={t`Recycling every other week. Bins go in the alley.`}
          {...line('trashNotes')}
        />
      </div>
      <div className="form-row wide">
        <Line label={t`Wi-Fi name`} hint={t`Only if you provide it.`} longest={32} {...line('wifiName')} />
        <Line label={t`Wi-Fi password`} longest={63} {...line('wifiPassword')} />
      </div>
      <Line
        label={t`Where do they park?`}
        example={t`Two spots in the driveway. Not on the grass.`}
        isWide
        {...line('parking')}
      />
      <Line
        label={t`How do they pay rent?`}
        hint={t`Leave out account numbers. An AI can’t change this without asking you.`}
        example={t`Zelle to rent@example.com by the 1st`}
        isWide
        {...line('howToPay')}
      />
      <p className="hint">{t`Anyone who scans the sticker can read all of this. Leave out names, door codes, and alarm numbers.`}</p>
      <div className="form-actions">
        <button type="submit" className="button" disabled={save.isBusy}>
          {save.isBusy ? t`Saving…` : yes}
        </button>
        <button type="button" className="text-button" onClick={onClose}>{t`Cancel`}</button>
      </div>
      <Problem error={save.error} />
    </form>
  );
}

interface LineProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  example?: string;
  type?: 'text' | 'tel';
  longest?: number;
  isWide?: boolean;
}

function Line({
  label,
  value,
  onChange,
  hint,
  example,
  type = 'text',
  longest = 300,
  isWide = false,
}: LineProps) {
  return (
    <Field label={label} {...(hint ? { hint } : {})} {...(isWide ? { className: 'wide' } : {})}>
      {(ids) => (
        <input
          {...ids}
          type={type}
          maxLength={longest}
          autoComplete="off"
          placeholder={example}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </Field>
  );
}
