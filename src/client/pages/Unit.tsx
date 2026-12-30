import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { unitWords } from '../../shared/buildings.ts';
import { localDate } from '../../shared/format.ts';
import type { ScannedSticker } from '../../shared/repairs.ts';
import { alsoKnows, trashNote, wifiCode } from '../../shared/sticker-words.ts';
import { plural, say, t } from '../../shared/translate.ts';
import { ApiError, sticker as scanned } from '../api.ts';
import { phoneLink } from '../repairs.ts';
import { tx } from '../rich.tsx';
import { useSky } from '../street/SkyProvider.tsx';
import { CopyText } from '../ui/CopyText.tsx';
import { DrawnRow, DrawnRows } from '../ui/DrawnRow.tsx';
import { PolicyLinks } from '../ui/PolicyLinks.tsx';
import { PublicPage } from '../ui/PublicPage.tsx';
import { QrCode } from '../ui/QrCode.tsx';
import { ReportForm, type Sent } from '../ui/ReportForm.tsx';
import { Section } from '../ui/Section.tsx';
import { FindTheWater, HowToTurn } from '../ui/StopTheWater.tsx';
import { Thing } from '../ui/Thing.tsx';
import '../ui/stop-the-water.css';
import './unit.css';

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
      <div className="inside">
        <Emergency token={token} sticker={sticker} />
        <Report token={token} phone={sticker.emergencyPhone} />
        {alsoKnows(sticker) !== null && <LivingHere sticker={sticker} />}
      </div>
      <PolicyLinks className="after-list" />
    </PublicPage>
  );
}

function Emergency({ token, sticker }: { token: string; sticker: ScannedSticker }) {
  const { waterShutoff, breaker, gasShutoff, emergencyPhone, emergencyNotes } = sticker;
  const [isPhotoMissing, setPhotoMissing] = useState(false);
  const waterPhotoId = isPhotoMissing ? null : sticker.waterPhotoId;
  return (
    <Section title={t`Stop the water`}>
      {waterPhotoId && (
        <a className="valve-photo" href={scanned.photo(token, waterPhotoId)}>
          <img
            src={scanned.photo(token, waterPhotoId)}
            alt={t`Where the water shuts off`}
            onError={() => setPhotoMissing(true)}
          />
        </a>
      )}
      {waterShutoff ? (
        <div className="the-valve">
          {!waterPhotoId && <Thing name="valve" size={84} />}
          <p className="first-thing">{waterShutoff}</p>
        </div>
      ) : waterPhotoId ? (
        <HowToTurn />
      ) : (
        <FindTheWater />
      )}
      <p className="soft small-valve">{t`Just a toilet or a sink? There’s a small valve right behind it or under it.`}</p>
      <div className="first-actions">
        {emergencyPhone && <CallButton phone={emergencyPhone} />}
        <a href="#report" className="button quiet to-report">{t`Tell them what broke`}</a>
      </div>
      <DrawnRows>
        {breaker && <DrawnRow picture={<Thing name="breaker" />} name={t`Power`} about={breaker} />}
        {gasShutoff && <DrawnRow picture={<Thing name="flame" />} name={t`Gas`} about={gasShutoff} />}
        <DrawnRow
          picture={<Thing name={gasShutoff ? 'door' : 'flame'} />}
          name={t`Smell gas?`}
          about={t`Get everyone out first and leave the lights alone. Then call 911 from outside.`}
        />
        {emergencyNotes && (
          <DrawnRow picture={<Thing name="house" />} name={t`Good to know`} about={emergencyNotes} />
        )}
      </DrawnRows>
    </Section>
  );
}

/** What someone who lives there would otherwise text the owner about. */
function LivingHere({ sticker }: { sticker: ScannedSticker }) {
  const { trashDay, trashNotes, wifiName, wifiPassword, parking, howToPay } = sticker;
  const soon = trashDay && trashNote(trashDay, localDate(new Date()));
  return (
    <Section title={t`Living here`}>
      <DrawnRows>
        {trashDay && (
          <DrawnRow
            picture={<Thing name="bins" />}
            name={t`Trash on ${say(trashDay)}`}
            about={
              (soon || trashNotes) && (
                <>
                  {soon && <strong>{soon}</strong>} {trashNotes}
                </>
              )
            }
          />
        )}
        {wifiName && (
          <DrawnRow picture={<Thing name="wifi" />} name={t`Wi-Fi: ${wifiName}`}>
            <Wifi name={wifiName} password={wifiPassword} />
          </DrawnRow>
        )}
        {parking && <DrawnRow picture={<Thing name="car" />} name={t`Parking`} about={parking} />}
        {howToPay && <DrawnRow picture={<Thing name="phone" />} name={t`Paying rent`} about={howToPay} />}
      </DrawnRows>
    </Section>
  );
}

function Wifi({ name, password }: { name: string; password: string | null }) {
  return (
    <>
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
