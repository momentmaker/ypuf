import { useState } from 'react';
import { flushSync } from 'react-dom';
import { useParams } from 'react-router';
import { unitWords } from '../../shared/buildings.ts';
import type { PropertyWithOwners, Unit } from '../../shared/records.ts';
import type { Sticker } from '../../shared/repairs.ts';
import { alsoKnows, type StickerPlace } from '../../shared/sticker-words.ts';
import { t } from '../../shared/translate.ts';
import { useRole } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { houseOf, nameOf } from '../properties.ts';
import { tx } from '../rich.tsx';
import { Confirm } from '../ui/Confirm.tsx';
import { Problem } from '../ui/Field.tsx';
import { PrintedSticker } from '../ui/PrintedSticker.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { type SameWords, StickerForm, sameWords } from '../ui/StickerForm.tsx';
import { Failed } from './Failed.tsx';

export function StickersPage() {
  const { propertyId = '' } = useParams();
  const { data: property, error, reload } = useRead('get_property', { propertyId });
  const { data: stickers, error: stickersError } = useRead(
    'list_stickers',
    property ? { clusterId: property.clusterId, propertyId } : null,
  );
  if (error) return <Failed error={error} onRetry={reload} />;
  if (!property) return <Page title={t`Stickers`}>{null}</Page>;
  return (
    <Page
      title={t`Stickers`}
      back={{ to: `/properties/${propertyId}`, label: nameOf(property) }}
      house={houseOf(property)}
    >
      <p className="sticker-intro">{t`Stick it inside a kitchen cabinet. Whoever finds water on the floor sees how to stop it, and tells you what broke with a few taps. If it can’t wait, you get an email right away. They never see your name.`}</p>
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
  const same = sameWords(stickers.at(-1));
  return (
    <div className="stickers">
      {ready.length > 1 && (
        <p className="after not-printed">
          <button type="button" className="button" onClick={() => print(null)}>
            {tx`Print all ${ready.length}`}
          </button>
        </p>
      )}
      {placesAt(property.units, stickers).map((unit) => {
        const sticker = stickers.find(({ unitId }) => unitId === (unit?.id ?? null));
        const title = unit === null ? nameOf(property) : unitWords(unit.name);
        const { street, city, state, zip } = property;
        const place = { unit: unit?.name ?? null, address: `${street}, ${city}, ${state} ${zip}` };
        const isLeftOut = !sticker?.isOn || (printing !== null && printing !== sticker.id);
        return (
          <div key={unit?.id ?? 'whole'} className={isLeftOut ? 'section not-printed' : 'section'}>
            {sticker ? (
              <OneSticker
                sticker={sticker}
                title={title}
                place={place}
                canWrite={canWrite}
                onPrint={() => print(sticker.id)}
              />
            ) : (
              <MissingSticker
                clusterId={property.clusterId}
                propertyId={property.id}
                unitId={unit?.id ?? null}
                title={title}
                canWrite={canWrite}
                same={same}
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
  place: StickerPlace;
  canWrite: boolean;
  onPrint: () => void;
}

function OneSticker({ sticker, title, place, canWrite, onPrint }: OneStickerProps) {
  const { id: stickerId, url, isOn } = sticker;
  const [isEditing, setEditing] = useState(false);
  const turn = useAction(() => op('update_sticker', { stickerId, isOn: !isOn }));
  return (
    <Section title={title}>
      {isEditing ? (
        <StickerForm
          place={{ clusterId: sticker.clusterId, propertyId: sticker.propertyId }}
          start={sticker}
          yes={t`Save`}
          onSave={(fields) => op('update_sticker', { stickerId, ...fields })}
          onClose={() => setEditing(false)}
        />
      ) : (
        <>
          {isOn ? (
            <>
              <PrintedSticker sticker={sticker} place={place} />
              {sticker.waterShutoff === null && (
                <p className="sticker-hint not-printed">
                  {sticker.waterPhotoId === null
                    ? t`It doesn’t say where the water shuts off. That’s the part that saves the floor.`
                    : t`Your photo of the shutoff shows up when they scan it. Say it in words too, for a phone with an empty battery.`}
                </p>
              )}
              {canWrite && alsoKnows(sticker) === null && (
                <p className="sticker-hint not-printed">{t`Add trash day and the Wi-Fi, and that’s two texts you never get again.`}</p>
              )}
            </>
          ) : (
            <p className="nothing">{t`Turned off. Scanning it shows nothing, and nobody can report with it.`}</p>
          )}
          <div className="form-actions not-printed">
            {isOn && (
              <button type="button" className="button" onClick={onPrint}>
                {tx`Print${<span className="unseen"> {tx`the sticker for ${title}`}</span>}`}
              </button>
            )}
            {isOn && (
              <a
                className="text-button"
                href={url}
                target="_blank"
                rel="noreferrer"
              >{t`See what they see`}</a>
            )}
            {canWrite && (
              <>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setEditing(true)}
                >{t`Change the words`}</button>
                <button
                  type="button"
                  className="text-button"
                  disabled={turn.isBusy}
                  onClick={() => turn.run()}
                >
                  {isOn ? t`Turn it off` : t`Turn it on`}
                </button>
                <Confirm
                  label={t`Get a new code`}
                  isQuiet
                  question={t`Get a new code?`}
                  yes={t`Get a new code`}
                  no={t`Keep this one`}
                  onYes={() => op('replace_sticker', { stickerId })}
                >{t`The sticker you printed stops working for good. Print the new one and put it up.`}</Confirm>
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
  clusterId: string;
  propertyId: string;
  unitId: string | null;
  title: string;
  canWrite: boolean;
  /** From the last one made here. */
  same: SameWords;
}

function MissingSticker({ clusterId, propertyId, unitId, title, canWrite, same }: MissingStickerProps) {
  const [isAdding, setAdding] = useState(false);
  return (
    <Section
      title={title}
      action={
        canWrite &&
        !isAdding && (
          <button
            type="button"
            className="text-button"
            onClick={() => setAdding(true)}
          >{t`Make its sticker`}</button>
        )
      }
    >
      {isAdding ? (
        <StickerForm
          place={{ clusterId, propertyId }}
          start={same}
          yes={t`Make it`}
          onSave={(fields) => op('create_sticker', { propertyId, unitId, ...fields })}
          onClose={() => setAdding(false)}
        />
      ) : (
        <p className="nothing">{t`No sticker yet.`}</p>
      )}
    </Section>
  );
}
