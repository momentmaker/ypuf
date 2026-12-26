import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { gapsForSign } from '../../shared/listings.ts';
import { questionsFor } from '../../shared/papers/index.ts';
import type { Answers, PaperFacts } from '../../shared/papers/paper.ts';
import type { ListingDetail } from '../../shared/records.ts';
import { say, t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { BeforeTheFirst } from '../pages/Papers.tsx';
import { typedPrice } from '../rent.ts';
import { Field, Problem } from './Field.tsx';
import { QrCode } from './QrCode.tsx';
import { Section } from './Section.tsx';
import './yard-sign-section.css';

/** The questions on the application paper that say how the owner chooses. */
const RULES = ['fee', 'income', 'rentalHistory', 'credit', 'criminal'];

export function YardSignSection({ listing }: { listing: ListingDetail }) {
  const [isChoosing, setChoosing] = useState(false);
  const { id: listingId, isOpen, signUrl } = listing;
  const stop = useAction(() => op('take_applications', { listingId, isOn: false }));
  const gaps = gapsForSign(listing);
  if (isChoosing) {
    return (
      <Section title={t`How you choose`} id="sign">
        <HowYouChoose listing={listing} onClose={() => setChoosing(false)} />
      </Section>
    );
  }
  if (isOpen && signUrl) {
    return (
      <Section title={t`The sign in the yard`} id="sign">
        <div className="yard-sign-on">
          <Link to={`/listings/${listingId}/sign`} className="yard-sign-code">
            <QrCode text={signUrl} label={t`The code for your sign. Open it to print.`} />
          </Link>
          <div>
            <p>{t`This is your code. Whoever scans it sees this ad and can apply. You get an email, and the applications show up at the top of this page. It stays the same for good, so print it once.`}</p>
            <div className="form-actions after">
              <Link to={`/listings/${listingId}/sign`} className="button">
                {t`Print the sign`}
              </Link>
              <a className="text-button" href={signUrl} target="_blank" rel="noreferrer">
                {t`See what they see`}
              </a>
              <button type="button" className="text-button" onClick={() => setChoosing(true)}>
                {t`Change how you choose`}
              </button>
              <button type="button" className="text-button" disabled={stop.isBusy} onClick={() => stop.run()}>
                {t`Stop taking applications`}
              </button>
            </div>
            <Problem error={stop.error} />
          </div>
        </div>
      </Section>
    );
  }
  return (
    <Section title={t`The sign in the yard`} id="sign">
      <p>{t`Put up one sign with a QR code. People scan it, see this ad, and apply on their phone. You read it all here, and nobody has to type a Social Security number.`}</p>
      {gaps.length > 0 ? (
        <>
          <p className="after">{t`Fix this in the ad first and save it. Then you get your code here:`}</p>
          <ul className="gaps after">
            {gaps.map(({ field, text }) => (
              <li key={text}>
                <a href={`#listing-${field}`}>{say(text)}</a>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="after">
          <button type="button" className="button" onClick={() => setChoosing(true)}>
            {signUrl === null ? t`Get the QR code` : t`Take applications`}
          </button>
        </p>
      )}
    </Section>
  );
}

interface HowYouChooseProps {
  listing: ListingDetail;
  onClose: () => void;
}

function HowYouChoose({ listing, onClose }: HowYouChooseProps) {
  const { clusterId, propertyId } = listing;
  const { data: shelf, error } = useRead('list_papers');
  const hasAgreed = shelf !== undefined && shelf.agreedOn !== null;
  const { data: written, error: problem } = useRead(
    'write_paper',
    hasAgreed ? { clusterId, propertyId, paper: 'application' } : null,
  );
  if (shelf?.agreedOn === null) return <BeforeTheFirst />;
  return (
    <>
      <Problem error={error ?? problem} />
      {written && <RulesForm listing={listing} facts={written.facts} onClose={onClose} />}
    </>
  );
}

function RulesForm({ listing, facts, onClose }: HowYouChooseProps & { facts: PaperFacts }) {
  const questions = questionsFor('application', facts).filter(({ id }) => RULES.includes(id));
  const [typed, setTyped] = useState<Answers>(() =>
    Object.fromEntries(questions.map(({ id, usual }) => [id, usual])),
  );
  const save = useAction(async () => {
    const answers = { ...facts.saved, ...typed, fee: typedPrice(typed.fee ?? '', 'fee') };
    await op('save_usual_answers', { clusterId: listing.clusterId, paper: 'application', answers });
    await op('take_applications', { listingId: listing.id, isOn: true });
    onClose();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  return (
    <form className="form narrow" onSubmit={submit}>
      <p>{t`Everyone reads this before they apply, and it’s the same for all of them. The first who meets it gets the home. Texas wants you to have it in writing.`}</p>
      {questions.map(({ id, label, hint, type }) => (
        <Field key={id} label={label} {...(hint && { hint })}>
          {(ids) => {
            const shared = {
              ...ids,
              required: true,
              value: typed[id] ?? '',
              onChange: (event: { target: { value: string } }) =>
                setTyped({ ...typed, [id]: event.target.value }),
            };
            return type === 'amount' ? (
              <input {...shared} className="amount" inputMode="decimal" placeholder="0" />
            ) : (
              <textarea {...shared} rows={2} maxLength={1000} />
            );
          }}
        </Field>
      ))}
      <div className="form-actions">
        <button type="submit" className="button" disabled={save.isBusy}>
          {save.isBusy ? t`One moment…` : listing.isOpen ? t`Save` : t`Take applications`}
        </button>
        <button type="button" className="text-button" onClick={onClose}>
          {t`Never mind`}
        </button>
      </div>
      <Problem error={save.error} />
    </form>
  );
}
