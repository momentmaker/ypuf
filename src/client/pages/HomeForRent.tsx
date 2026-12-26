import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { PublicAd, ScannedSign } from '../../shared/applying.ts';
import { unitWords } from '../../shared/buildings.ts';
import { longDate } from '../../shared/dates.ts';
import { localDate } from '../../shared/format.ts';
import { listingFacts, wholeDollars } from '../../shared/listings.ts';
import { say, t } from '../../shared/translate.ts';
import { yardSign } from '../api.ts';
import { houseOf } from '../properties.ts';
import { contactLink } from '../repairs.ts';
import { useSky } from '../street/SkyProvider.tsx';
import { Rules } from '../ui/ApplicantForm.tsx';
import { PolicyLinks } from '../ui/PolicyLinks.tsx';
import { PublicPage } from '../ui/PublicPage.tsx';
import { Section } from '../ui/Section.tsx';
import { useLoaded } from '../ui/useLoaded.ts';
import './home-for-rent.css';

export const homeName = ({ place, unit }: Pick<PublicAd, 'place' | 'unit'>): string =>
  [place.street, ...(unit === null ? [] : [unitWords(unit)])].join(t`, `);

/** Cleaning and repairs take the time they take, so a guess never looks like a promise. */
function readyWords(day: string, isGuess: boolean, today: string): string {
  if (isGuess) return day <= today ? t`Soon` : t`Around ${longDate(day)}`;
  return day <= today ? t`Now` : longDate(day);
}

/** What the sign in the yard opens. */
export function HomeForRentPage() {
  const { code = '', listingId } = useParams();
  const { standAt } = useSky();
  const { value: sign, problem } = useLoaded(code, yardSign.read);
  useEffect(() => {
    if (sign) standAt(sign.state, sign.zip);
  }, [sign, standAt]);
  if (problem !== null) {
    return (
      <PublicPage title={t`Not for rent now`}>
        <p>{problem}</p>
      </PublicPage>
    );
  }
  if (!sign) return <PublicPage title={t`One moment`}>{null}</PublicPage>;
  const [first, ...more] = sign.ads;
  const ad = sign.ads.find(({ id }) => id === listingId) ?? (more.length === 0 ? first : undefined);
  return ad ? <OneHome sign={sign} ad={ad} code={code} /> : <SeveralHomes sign={sign} code={code} />;
}

function SeveralHomes({ sign, code }: { sign: ScannedSign; code: string }) {
  const [first] = sign.ads;
  return (
    <PublicPage
      title={first?.place.street ?? ''}
      subtitle={t`${sign.ads.length} homes for rent here`}
      house={houseOf(sign.home)}
    >
      <ul className="rows">
        {sign.ads.map((ad) => (
          <li key={ad.id} className="row">
            <span className="grow">
              <Link to={`/home/${code}/${ad.id}`} className="name">
                {ad.unit === null ? t`The whole place` : unitWords(ad.unit)}
              </Link>
              <span className="soft">{ad.headline}</span>
            </span>
            {ad.rent && <span className="number">{wholeDollars(ad.rent)}</span>}
          </li>
        ))}
      </ul>
      <PolicyLinks className="after-list" />
    </PublicPage>
  );
}

function OneHome({ sign, ad, code }: { sign: ScannedSign; ad: PublicAd; code: string }) {
  const { place, contact, availableOn } = ad;
  const today = localDate(new Date());
  const facts = listingFacts(ad, today).filter(
    ({ label }) => !['Rent', 'Available', 'Contact'].includes(label),
  );
  const reach = contact === null ? null : contactLink(contact);
  return (
    <PublicPage
      title={homeName(ad)}
      subtitle={`${place.city}, ${place.state} ${place.zip}`}
      house={houseOf(sign.home)}
    >
      <div className="for-rent">
        <div className="for-rent-ad">
          {ad.rent && <p className="for-rent-price">{t`${wholeDollars(ad.rent)} a month`}</p>}
          {ad.headline && <h2>{ad.headline}</h2>}
          <Photos code={code} ad={ad} />
          {ad.description && <p className="for-rent-words">{ad.description}</p>}
          <dl className="facts">
            {availableOn && (
              <div>
                <dt>{t`Ready`}</dt>
                <dd>{readyWords(availableOn, ad.isGuess, today)}</dd>
              </div>
            )}
            {facts.map(({ label, value }) => (
              <div key={label}>
                <dt>{say(label)}</dt>
                <dd>{say(value)}</dd>
              </div>
            ))}
          </dl>
          {contact && (
            <p className="after">
              {t`Questions, or want to see it?`}{' '}
              {reach ? <a href={reach}>{contact}</a> : <strong>{contact}</strong>}
            </p>
          )}
        </div>
        <Section title={t`How ${ad.rules.landlord} chooses`}>
          <Rules rules={ad.rules} />
        </Section>
      </div>
      <div className="save-bar for-rent-apply">
        <Link to={`/home/${code}/${ad.id}/apply`} className="button">
          {t`Apply for it`}
        </Link>
        <span className="soft">{t`No account, no Social Security number.`}</span>
      </div>
      <PolicyLinks />
    </PublicPage>
  );
}

/** One beside the other, to swipe through. */
function Photos({ code, ad }: { code: string; ad: PublicAd }) {
  const [gone, setGone] = useState<string[]>([]);
  const photos = ad.photos.filter(({ id }) => !gone.includes(id));
  if (photos.length === 0) return null;
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a row that scrolls has to be reachable with the keyboard
    <ul className="for-rent-photos" tabIndex={0} aria-label={t`Photos`}>
      {photos.map(({ id }, i) => (
        <li key={id}>
          <img
            src={yardSign.photo(code, id)}
            alt={t`The home, ${i + 1} of ${photos.length}`}
            loading={i === 0 ? 'eager' : 'lazy'}
            decoding="async"
            onError={() => setGone((all) => [...all, id])}
          />
        </li>
      ))}
    </ul>
  );
}
