import { type FormEvent, useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { unitWords } from '../../shared/buildings.ts';
import { localDate } from '../../shared/format.ts';
import { MOST_REPORT_PHOTOS, type ScannedSticker } from '../../shared/repairs.ts';
import { alsoKnows, trashNote, wifiCode } from '../../shared/sticker-words.ts';
import { plural, say, t } from '../../shared/translate.ts';
import { ApiError, sticker as scanned } from '../api.ts';
import { useAction } from '../data.ts';
import { shrinkPhoto } from '../photos.ts';
import { phoneLink } from '../repairs.ts';
import { tx } from '../rich.tsx';
import { useSky } from '../street/SkyProvider.tsx';
import { CopyText } from '../ui/CopyText.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { PolicyLinks } from '../ui/PolicyLinks.tsx';
import { PublicPage } from '../ui/PublicPage.tsx';
import { QrCode } from '../ui/QrCode.tsx';
import { Section } from '../ui/Section.tsx';

/** What the sticker inside a rental opens. Water first, because someone may be standing in it. */
export function UnitPage() {
  const { token = '' } = useParams();
  const { standAt } = useSky();
  const [sticker, setSticker] = useState<ScannedSticker | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let isCurrent = true;
    scanned.read(token).then(
      (found) => {
        if (!isCurrent) return;
        setSticker(found);
        standAt(found.state, found.zip);
      },
      (thrown: unknown) => {
        if (!isCurrent) return;
        setProblem(thrown instanceof ApiError ? thrown.message : t`Something went wrong. Reload the page.`);
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [token, standAt]);

  if (problem !== null) {
    return (
      <PublicPage title={t`Need to stop the water?`}>
        <FindTheWater />
        <p className="after soft">{problem}</p>
      </PublicPage>
    );
  }
  if (!sticker) return <PublicPage title={t`One moment`}>{null}</PublicPage>;
  const { street, city, state, zip, unit } = sticker;
  return (
    <PublicPage
      title={unit === null ? street : `${unitWords(unit)}, ${street}`}
      subtitle={`${city}, ${state} ${zip}`}
    >
      <div className="columns">
        <div>
          <Emergency sticker={sticker} />
          {alsoKnows(sticker) !== null && <LivingHere sticker={sticker} />}
        </div>
        <Report token={token} phone={sticker.emergencyPhone} />
      </div>
      <PolicyLinks className="after-list" />
    </PublicPage>
  );
}

function FindTheWater() {
  return (
    <>
      <p className="first-thing">{t`Find where the pipe comes in: under the kitchen sink, by the water heater, in the garage, or in a box near the street.`}</p>
      <p>{t`Turn a round handle to the right until it stops. Turn a lever until it sits across the pipe.`}</p>
    </>
  );
}

function Emergency({ sticker }: { sticker: ScannedSticker }) {
  const { waterShutoff, breaker, gasShutoff, emergencyPhone, emergencyNotes } = sticker;
  const facts: [string, string | null][] = [
    [t`Power`, breaker],
    [t`Gas`, gasShutoff],
    [t`Good to know`, emergencyNotes],
  ];
  const known = facts.filter(([, value]) => value !== null);
  return (
    <Section title={t`Stop the water`}>
      {waterShutoff === null ? <FindTheWater /> : <p className="first-thing">{waterShutoff}</p>}
      <p className="soft">{t`Just a toilet or a sink? There’s a small valve right behind it or under it.`}</p>
      <div className="first-actions">
        {emergencyPhone && <CallButton phone={emergencyPhone} />}
        <a href="#report" className="button quiet to-report">{t`Tell them what broke`}</a>
      </div>
      <dl className="facts after">
        {known.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
        <div>
          <dt>{t`Smell gas?`}</dt>
          <dd>{t`Get everyone out first and leave the lights alone. Then call 911 from outside.`}</dd>
        </div>
      </dl>
    </Section>
  );
}

/** What someone who lives there would otherwise text the owner about. */
function LivingHere({ sticker }: { sticker: ScannedSticker }) {
  const { trashDay, trashNotes, wifiName, wifiPassword, parking, howToPay } = sticker;
  const soon = trashDay && trashNote(trashDay, localDate(new Date()));
  return (
    <Section title={t`Living here`}>
      <dl className="facts">
        {trashDay && (
          <div>
            <dt>{t`Trash day`}</dt>
            <dd>
              <p>
                {soon ? (
                  <>
                    {t`${say(trashDay)}.`} <strong>{soon}</strong>
                  </>
                ) : (
                  say(trashDay)
                )}
              </p>
              {trashNotes && <p className="soft">{trashNotes}</p>}
            </dd>
          </div>
        )}
        {wifiName && (
          <div>
            <dt>{t`Wi-Fi`}</dt>
            <dd>
              <Wifi name={wifiName} password={wifiPassword} />
            </dd>
          </div>
        )}
        {parking && (
          <div>
            <dt>{t`Parking`}</dt>
            <dd>{parking}</dd>
          </div>
        )}
        {howToPay && (
          <div>
            <dt>{t`Paying rent`}</dt>
            <dd>{howToPay}</dd>
          </div>
        )}
      </dl>
    </Section>
  );
}

function Wifi({ name, password }: { name: string; password: string | null }) {
  return (
    <>
      {name}
      {password && (
        <span className="wifi-password">
          <code>{password}</code>
          <CopyText text={password} label={t`Copy password`} />
        </span>
      )}
      <details className="more wifi-guest">
        <summary>{t`Let a guest scan it`}</summary>
        <QrCode text={wifiCode(name, password)} label={t`Code that joins ${name}`} />
      </details>
    </>
  );
}

function CallButton({ phone }: { phone: string }) {
  return (
    <a className="button" href={phoneLink(phone)}>
      {tx`Call ${phone}`}
    </a>
  );
}

interface Photo {
  id: string;
  blob: Blob;
  preview: string;
}

interface Sent {
  isUrgent: boolean;
  lostPhotos: number;
}

function Report({ token, phone }: { token: string; phone: string | null }) {
  const [sent, setSent] = useState<Sent | null>(null);
  if (!sent) return <ReportForm token={token} onSent={setSent} />;
  return (
    <Section title={t`It’s on their list`}>
      <div role="status">
        <p>
          {tx`Whoever looks after this place can see your report now.${sent.isUrgent && t` If it can’t wait, call them too.`}`}
        </p>
        {sent.lostPhotos > 0 && (
          <p className="after">
            {tx`${plural(sent.lostPhotos, 'photo')} didn’t go through, but the report did. Keep the photos to show them.`}
          </p>
        )}
      </div>
      {sent.isUrgent && phone && (
        <p className="after">
          <CallButton phone={phone} />
        </p>
      )}
      <p className="after">
        <button
          type="button"
          className="text-button"
          onClick={() => setSent(null)}
        >{t`Report something else`}</button>
      </p>
    </Section>
  );
}

function ReportForm({ token, onSent }: { token: string; onSent: (sent: Sent) => void }) {
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [isUrgent, setUrgent] = useState<boolean | null>(null);
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const send = useAction(async () => {
    const lostPhotos = await scanned.report(
      token,
      {
        title,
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
  return (
    <Section title={t`Tell them what broke`} id="report">
      <form className="form" onSubmit={submit}>
        <Field label={t`What’s wrong?`}>
          {(ids) => (
            <input
              {...ids}
              required
              maxLength={120}
              autoComplete="off"
              placeholder={t`Water under the kitchen sink`}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          )}
        </Field>
        <fieldset className="options">
          <legend>{t`Can it wait?`}</legend>
          <label>
            <input
              type="radio"
              name="urgent"
              required
              checked={isUrgent === true}
              onChange={() => setUrgent(true)}
            />
            {t`No. It’s water, heat, power, or not safe`}
          </label>
          <label>
            <input
              type="radio"
              name="urgent"
              required
              checked={isUrgent === false}
              onChange={() => setUrgent(false)}
            />
            {t`Yes, a few days is fine`}
          </label>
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
      </form>
    </Section>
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
        <label className="button quiet pick">
          {isBusy ? t`One moment…` : photos.length === 0 ? t`Add photos` : t`Add another photo`}
          <input
            type="file"
            className="unseen"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={isBusy}
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              event.target.value = '';
              if (files.length > 0) void add(files);
            }}
          />
        </label>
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
