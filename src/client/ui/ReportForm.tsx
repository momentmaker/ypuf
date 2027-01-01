import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { MOST_REPORT_PHOTOS } from '../../shared/repairs.ts';
import { plural, t } from '../../shared/translate.ts';
import { sticker as scanned } from '../api.ts';
import { BROKEN_THINGS, type BrokenThing, reportOf, type Trouble } from '../broken.ts';
import { useAction } from '../data.ts';
import { shrinkPhoto } from '../photos.ts';
import { tx } from '../rich.tsx';
import { CameraOrFile } from './CameraOrFile.tsx';
import { Field, Problem } from './Field.tsx';
import { ACCEPTED_PHOTOS } from './FilePicker.tsx';
import './report-form.css';
import { Section } from './Section.tsx';
import { Thing } from './Thing.tsx';
import type { ThingName } from './thing-names.ts';

interface Photo {
  id: string;
  blob: Blob;
  preview: string;
}

export interface Sent {
  isUrgent: boolean;
  lostPhotos: number;
}

/** Nothing in the pictures or in the list fits, so they say it in their own words. */
const OTHER = 'other';

interface ReportFormProps {
  token: string;
  onSent: (sent: Sent) => void;
}

/** Mostly taps, for somebody with wet feet, or who reads little English. */
export function ReportForm({ token, onSent }: ReportFormProps) {
  const [thing, setThing] = useState<BrokenThing | typeof OTHER | null>(null);
  const [trouble, setTrouble] = useState<Trouble | typeof OTHER | null>(null);
  const [typed, setTyped] = useState('');
  const [details, setDetails] = useState('');
  const [isUrgent, setUrgent] = useState<boolean | null>(null);
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const chooseThing = (next: BrokenThing | typeof OTHER | null) => {
    setThing(next);
    setTrouble(next === OTHER ? OTHER : null);
    setTyped('');
    setUrgent(null);
  };
  const chooseTrouble = (next: Trouble | typeof OTHER) => {
    setTrouble(next);
    setUrgent(next !== OTHER && next.cantWait ? true : null);
  };
  const send = useAction(async () => {
    const lostPhotos = await scanned.report(
      token,
      {
        ...reportOf({
          thing: thing === OTHER ? null : thing,
          trouble: trouble === OTHER ? null : trouble,
          typed,
        }),
        isUrgent: isUrgent === true,
        ...(details.trim() && { details }),
        ...(name.trim() && { name }),
        ...(contact.trim() && { contact }),
      },
      photos.map(({ blob }) => blob),
    );
    for (const { preview } of photos) URL.revokeObjectURL(preview);
    onSent({ isUrgent: isUrgent === true, lostPhotos });
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send.run();
  };
  if (thing === null) return <WhatBroke onChoose={chooseThing} />;
  return (
    <Section title={t`Tell them what broke`} id="report">
      <form className="form" onSubmit={submit}>
        <Chosen thing={thing} onBack={() => chooseThing(null)} />
        {thing !== OTHER && (
          <fieldset className="troubles">
            <legend className="unseen">{t`What’s wrong?`}</legend>
            {[...thing.troubles, OTHER as typeof OTHER].map((one) => (
              <Pill
                key={one === OTHER ? OTHER : one.title}
                group="trouble"
                isChosen={trouble === one}
                onChoose={() => chooseTrouble(one)}
              >
                {one === OTHER ? t`Something else` : one.words}
              </Pill>
            ))}
          </fieldset>
        )}
        {trouble === OTHER && (
          <Field label={t`What’s wrong?`}>
            {(ids) => (
              <input
                {...ids}
                required
                maxLength={100}
                autoComplete="off"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
              />
            )}
          </Field>
        )}
        {trouble !== null && (
          <>
            <fieldset className="can-wait">
              <legend>{t`Can it wait?`}</legend>
              <Wait thing="clock" isChosen={isUrgent === true} onChoose={() => setUrgent(true)}>
                <b>{t`It can’t wait`}</b>
                {t`Water, heat, power, or not safe`}
              </Wait>
              <Wait thing="week" isChosen={isUrgent === false} onChoose={() => setUrgent(false)}>
                <b>{t`It can wait`}</b>
                {t`A few days is fine`}
              </Wait>
            </fieldset>
            <PhotoPicker photos={photos} onChange={setPhotos} />
            <Field label={t`Anything else?`}>
              {(ids) => (
                <textarea
                  {...ids}
                  maxLength={2000}
                  placeholder={t`When it started, and when someone can come by`}
                  value={details}
                  onChange={(event) => setDetails(event.target.value)}
                />
              )}
            </Field>
            <div className="form-row">
              <Field label={t`Your name`}>
                {(ids) => (
                  <input
                    {...ids}
                    maxLength={100}
                    autoComplete="name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                )}
              </Field>
              <Field label={t`Your phone or email`}>
                {(ids) => (
                  <input
                    {...ids}
                    maxLength={200}
                    value={contact}
                    onChange={(event) => setContact(event.target.value)}
                  />
                )}
              </Field>
            </div>
            <div className="form-actions">
              <button type="submit" className="button" disabled={send.isBusy}>
                {send.isBusy ? t`Sending…` : t`Send it`}
              </button>
            </div>
            <Problem error={send.error} />
          </>
        )}
      </form>
    </Section>
  );
}

function WhatBroke({ onChoose }: { onChoose: (thing: BrokenThing | typeof OTHER) => void }) {
  return (
    <Section title={t`What broke?`} id="report">
      <ul className="what-broke">
        {BROKEN_THINGS.map((thing) => (
          <li key={thing.picture}>
            <button type="button" onClick={() => onChoose(thing)}>
              <Thing name={thing.picture} />
              {thing.name}
            </button>
          </li>
        ))}
        <li>
          <button type="button" onClick={() => onChoose(OTHER)}>
            <Thing name="toolbox" />
            {t`Something else`}
          </button>
        </li>
      </ul>
    </Section>
  );
}

function Chosen({ thing, onBack }: { thing: BrokenThing | typeof OTHER; onBack: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // The button they tapped is gone, so whoever can't see the page would be lost.
  useEffect(() => heading.current?.focus(), []);
  return (
    <div className="chosen-thing">
      <Thing name={thing === OTHER ? 'toolbox' : thing.picture} />
      <h3 ref={heading} tabIndex={-1}>
        {thing === OTHER ? t`Something else` : thing.name}
      </h3>
      <button type="button" className="text-button" onClick={onBack}>{t`Not this`}</button>
    </div>
  );
}

interface PillProps {
  group: string;
  isChosen: boolean;
  onChoose: () => void;
  children: ReactNode;
}

function Pill({ group, isChosen, onChoose, children }: PillProps) {
  return (
    <label className="trouble">
      <input type="radio" className="unseen" name={group} required checked={isChosen} onChange={onChoose} />
      {children}
    </label>
  );
}

function Wait({ thing, isChosen, onChoose, children }: Omit<PillProps, 'group'> & { thing: ThingName }) {
  return (
    <label className="wait">
      <input type="radio" className="unseen" name="urgent" required checked={isChosen} onChange={onChoose} />
      <Thing name={thing} />
      <span>{children}</span>
    </label>
  );
}

interface PhotoPickerProps {
  photos: Photo[];
  onChange: (photos: Photo[]) => void;
}

function PhotoPicker({ photos, onChange }: PhotoPickerProps) {
  const [unreadable, setUnreadable] = useState(0);
  const [isBusy, setBusy] = useState(false);
  const room = MOST_REPORT_PHOTOS - photos.length;
  const add = async (files: File[]) => {
    setBusy(true);
    const picked = await Promise.allSettled(files.slice(0, room).map(shrinkPhoto));
    const added = picked.flatMap((one) =>
      one.status === 'fulfilled'
        ? [{ id: crypto.randomUUID(), blob: one.value, preview: URL.createObjectURL(one.value) }]
        : [],
    );
    setUnreadable(picked.length - added.length);
    onChange([...photos, ...added]);
    setBusy(false);
  };
  const remove = (photo: Photo) => {
    URL.revokeObjectURL(photo.preview);
    onChange(photos.filter(({ id }) => id !== photo.id));
  };
  return (
    <div className="field">
      {photos.length > 0 && (
        <ul className="picked">
          {photos.map((photo, i) => (
            <li key={photo.id}>
              <img className="thumb" src={photo.preview} alt={t`${i + 1} of ${photos.length} to send`} />
              <button
                type="button"
                className="text-button quiet"
                aria-label={t`Remove photo ${i + 1}`}
                onClick={() => remove(photo)}
              >{t`Remove`}</button>
            </li>
          ))}
        </ul>
      )}
      {room > 0 && (
        <div className="camera-or-file">
          <CameraOrFile
            className="button quiet"
            camera={photos.length === 0 ? t`Take a photo` : t`Take another photo`}
            saved={t`Pick saved ones`}
            accept={ACCEPTED_PHOTOS}
            isBusy={isBusy}
            busyWords={t`One moment…`}
            isMultiple
            onPick={add}
          >
            {photos.length === 0 ? t`Add photos` : t`Add another photo`}
          </CameraOrFile>
        </div>
      )}
      {photos.length === 0 && (
        <p className="hint">{tx`Up to ${MOST_REPORT_PHOTOS}. They help more than words.`}</p>
      )}
      {unreadable > 0 && (
        <p className="problem" role="alert">
          {tx`${plural(unreadable, 'photo')} couldn’t be opened. Try a screenshot of it.`}
        </p>
      )}
    </div>
  );
}
