import { type FormEvent, useState } from 'react';
import { flushSync } from 'react-dom';
import { useParams } from 'react-router';
import { unitWords } from '../../shared/buildings.ts';
import type { PropertyWithOwners, Unit } from '../../shared/records.ts';
import type { Shutoffs, Sticker } from '../../shared/repairs.ts';
import { useRole } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { houseOf, nameOf } from '../properties.ts';
import { Confirm } from '../ui/Confirm.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { PrintedSticker } from '../ui/PrintedSticker.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { Failed } from './Failed.tsx';

export function StickersPage() {
  const { propertyId = '' } = useParams();
  const { data: property, error, reload } = useRead('get_property', { propertyId });
  const { data: stickers, error: stickersError } = useRead(
    'list_stickers',
    property ? { clusterId: property.clusterId, propertyId } : null,
  );
  if (error) return <Failed error={error} onRetry={reload} />;
  if (!property) return <Page title="Stickers">{null}</Page>;
  return (
    <Page
      title="Stickers"
      back={{ to: `/properties/${propertyId}`, label: nameOf(property) }}
      house={houseOf(property)}
    >
      <p className="sticker-intro">
        Print one for each home and stick it inside a kitchen cabinet door. Whoever finds water on the floor
        sees how to stop it, and can tell you what broke, with photos. They don’t need an account, and they
        never see your name or anything else you keep here.
      </p>
      <Problem error={stickersError} />
      {stickers && <Stickers property={property} stickers={stickers} />}
    </Page>
  );
}

/** Each unit gets one. A home without units gets one too. */
function placesAt(units: Unit[], stickers: Sticker[]): (Unit | null)[] {
  const hasOneForAll = stickers.some(({ unitId }) => unitId === null);
  return units.length === 0 || hasOneForAll ? [null, ...units] : units;
}

function Stickers({ property, stickers }: { property: PropertyWithOwners; stickers: Sticker[] }) {
  const { canWrite } = useRole(property.clusterId);
  const [printing, setPrinting] = useState<string | null>(null);
  const print = (stickerId: string | null) => {
    flushSync(() => setPrinting(stickerId));
    window.print();
  };
  const ready = stickers.filter(({ isOn }) => isOn);
  const { emergencyPhone = null, emergencyNotes = null } = stickers.at(-1) ?? {};
  return (
    <div className="stickers">
      {ready.length > 1 && (
        <p className="after not-printed">
          <button type="button" className="button" onClick={() => print(null)}>
            Print all {ready.length}
          </button>
        </p>
      )}
      {placesAt(property.units, stickers).map((unit) => {
        const sticker = stickers.find(({ unitId }) => unitId === (unit?.id ?? null));
        const title = unit === null ? nameOf(property) : unitWords(unit.name);
        const { street, city, state, zip } = property;
        const address = `${unit === null ? '' : `${unitWords(unit.name)}, `}${street}, ${city}, ${state} ${zip}`;
        const isLeftOut = !sticker?.isOn || (printing !== null && printing !== sticker.id);
        return (
          <div key={unit?.id ?? 'whole'} className={isLeftOut ? 'section not-printed' : 'section'}>
            {sticker ? (
              <OneSticker
                sticker={sticker}
                title={title}
                address={address}
                canWrite={canWrite}
                onPrint={() => print(sticker.id)}
              />
            ) : (
              <MissingSticker
                propertyId={property.id}
                unitId={unit?.id ?? null}
                title={title}
                canWrite={canWrite}
                same={{ emergencyPhone, emergencyNotes }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

interface OneStickerProps {
  sticker: Sticker;
  title: string;
  address: string;
  canWrite: boolean;
  onPrint: () => void;
}

function OneSticker({ sticker, title, address, canWrite, onPrint }: OneStickerProps) {
  const { id: stickerId, url, isOn } = sticker;
  const [isEditing, setEditing] = useState(false);
  const turn = useAction(() => op('update_sticker', { stickerId, isOn: !isOn }));
  return (
    <Section title={title}>
      {isEditing ? (
        <StickerForm
          start={sticker}
          yes="Save"
          onSave={(fields) => op('update_sticker', { stickerId, ...fields })}
          onClose={() => setEditing(false)}
        />
      ) : (
        <>
          {isOn ? (
            <>
              <PrintedSticker sticker={sticker} address={address} />
              {sticker.waterShutoff === null && (
                <p className="sticker-hint not-printed">
                  It doesn’t say where the water shuts off. That’s the part that saves the floor.
                </p>
              )}
            </>
          ) : (
            <p className="nothing">Turned off. Scanning it shows nothing, and nobody can report with it.</p>
          )}
          <div className="form-actions not-printed">
            {isOn && (
              <button type="button" className="button" onClick={onPrint}>
                Print<span className="unseen"> the sticker for {title}</span>
              </button>
            )}
            {isOn && (
              <a className="text-button" href={url} target="_blank" rel="noreferrer">
                See what they see
              </a>
            )}
            {canWrite && (
              <>
                <button type="button" className="text-button" onClick={() => setEditing(true)}>
                  Change the words
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={turn.isBusy}
                  onClick={() => turn.run()}
                >
                  {isOn ? 'Turn it off' : 'Turn it on'}
                </button>
                <Confirm
                  label="Get a new code"
                  isQuiet
                  question="Get a new code?"
                  yes="Get a new code"
                  no="Keep this one"
                  onYes={() => op('replace_sticker', { stickerId })}
                >
                  The sticker you printed stops working for good. Print the new one and put it up.
                </Confirm>
              </>
            )}
          </div>
          <Problem error={turn.error} />
        </>
      )}
    </Section>
  );
}

interface MissingStickerProps {
  propertyId: string;
  unitId: string | null;
  title: string;
  canWrite: boolean;
  /** What is likely the same as on the last one. Not the shutoffs: a wrong one floods the floor. */
  same: Pick<Shutoffs, 'emergencyPhone' | 'emergencyNotes'>;
}

function MissingSticker({ propertyId, unitId, title, canWrite, same }: MissingStickerProps) {
  const [isAdding, setAdding] = useState(false);
  return (
    <Section
      title={title}
      action={
        canWrite &&
        !isAdding && (
          <button type="button" className="text-button" onClick={() => setAdding(true)}>
            Make its sticker
          </button>
        )
      }
    >
      {isAdding ? (
        <StickerForm
          start={{ waterShutoff: null, breaker: null, gasShutoff: null, ...same }}
          yes="Make it"
          onSave={(fields) => op('create_sticker', { propertyId, unitId, ...fields })}
          onClose={() => setAdding(false)}
        />
      ) : (
        <p className="nothing">No sticker yet.</p>
      )}
    </Section>
  );
}

interface StickerFormProps {
  start: Shutoffs;
  yes: string;
  onSave: (fields: Shutoffs) => Promise<unknown>;
  onClose: () => void;
}

const orNull = (typed: string) => typed.trim() || null;

function StickerForm({ start, yes, onSave, onClose }: StickerFormProps) {
  const [water, setWater] = useState(start.waterShutoff ?? '');
  const [breaker, setBreaker] = useState(start.breaker ?? '');
  const [gas, setGas] = useState(start.gasShutoff ?? '');
  const [phone, setPhone] = useState(start.emergencyPhone ?? '');
  const [notes, setNotes] = useState(start.emergencyNotes ?? '');
  const save = useAction(async () => {
    await onSave({
      waterShutoff: orNull(water),
      breaker: orNull(breaker),
      gasShutoff: orNull(gas),
      emergencyPhone: orNull(phone),
      emergencyNotes: orNull(notes),
    });
    onClose();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  return (
    <form className="inline-form narrow" onSubmit={submit}>
      <Field
        label="Where does the water shut off?"
        hint="Say where it is and which way it turns, for someone who has never seen it."
        className="wide"
      >
        {(ids) => (
          <textarea
            {...ids}
            maxLength={300}
            placeholder="Under the kitchen sink, back left. Turn the red handle to the right until it stops."
            value={water}
            // biome-ignore lint/a11y/noAutofocus: the person just opened this form
            autoFocus
            onChange={(event) => setWater(event.target.value)}
          />
        )}
      </Field>
      <Field label="Where’s the breaker box?">
        {(ids) => (
          <input
            {...ids}
            maxLength={300}
            autoComplete="off"
            placeholder="In the garage, gray door"
            value={breaker}
            onChange={(event) => setBreaker(event.target.value)}
          />
        )}
      </Field>
      <Field label="Where does the gas shut off?">
        {(ids) => (
          <input
            {...ids}
            maxLength={300}
            autoComplete="off"
            placeholder="At the meter outside, east wall"
            value={gas}
            onChange={(event) => setGas(event.target.value)}
          />
        )}
      </Field>
      <Field label="Who can they call at any hour?">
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
      <Field
        label="Anything else in an emergency?"
        hint="Anyone who scans it can read all of this. Leave out names, door codes, and alarm numbers."
        className="wide"
      >
        {(ids) => (
          <input
            {...ids}
            maxLength={500}
            autoComplete="off"
            placeholder="The side gate sticks. Lift it."
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        )}
      </Field>
      <div className="form-actions">
        <button type="submit" className="button" disabled={save.isBusy}>
          {save.isBusy ? 'Saving…' : yes}
        </button>
        <button type="button" className="text-button" onClick={onClose}>
          Cancel
        </button>
      </div>
      <Problem error={save.error} />
    </form>
  );
}
