import { type ReactNode, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import type { MyApplication } from '../../shared/applying.ts';
import { longDate } from '../../shared/dates.ts';
import { firstNamesOf } from '../../shared/letters.ts';
import { t } from '../../shared/translate.ts';
import { myApplication } from '../api.ts';
import { dropDraft, emptyPart, keepDraft, keptDraft, newLink, partToSend } from '../applicant-draft.ts';
import { tx } from '../rich.tsx';
import { useSky } from '../street/SkyProvider.tsx';
import { ApplicantForm } from '../ui/ApplicantForm.tsx';
import { Confirm } from '../ui/Confirm.tsx';
import { CopyText } from '../ui/CopyText.tsx';
import { PaperSheet } from '../ui/PaperSheet.tsx';
import { PolicyLinks } from '../ui/PolicyLinks.tsx';
import { PublicPage } from '../ui/PublicPage.tsx';
import { SavePdf } from '../ui/SavePdf.tsx';
import { Section } from '../ui/Section.tsx';
import { signedLine, signedPdf } from '../ui/signed-application.ts';
import { useLoaded } from '../ui/useLoaded.ts';

const firstName = (name: string): string => firstNamesOf([{ name, email: null, phone: null }]);

interface Found {
  token: string;
  mine: MyApplication;
}

/**
 * Once their part went through, only their own link works. When the answer to that got lost on the way, this tab still
 * knows it.
 */
async function findMine(token: string): Promise<Found> {
  try {
    return { token, mine: await myApplication.read(token) };
  } catch (error) {
    const { own } = keptDraft(token, { own: '' });
    const mine = own === '' ? null : await myApplication.read(own).catch(() => null);
    if (mine === null) throw error;
    // From here on, only their own link leads to it, also for whoever uses this phone next.
    dropDraft(token);
    return { token: own, mine };
  }
}

/** What the link in their email opens: their part to fill in, or where it stands. */
export function MyApplicationPage() {
  const { token = '' } = useParams();
  const { standAt } = useSky();
  const navigate = useNavigate();
  const { value, problem, setValue } = useLoaded(token, findMine);
  const mine = value?.mine;
  const now = value?.token;
  useEffect(() => {
    if (now !== undefined && now !== token) navigate(`/application/${now}`, { replace: true });
  }, [now, token, navigate]);
  useEffect(() => {
    if (mine) standAt(mine.state, mine.zip);
  }, [mine, standAt]);
  if (problem !== null) {
    return (
      <PublicPage title={t`Nothing here anymore`}>
        <p>{problem}</p>
      </PublicPage>
    );
  }
  if (!mine) return <PublicPage title={t`One moment`}>{null}</PublicPage>;
  const show = (after: MyApplication) => {
    setValue({ token, mine: after });
    window.scrollTo({ top: 0 });
  };
  const canFillIn = mine.me.signedAt === null && mine.status === 'waiting' && mine.isOpen;
  return (
    <PublicPage title={titleFor(mine)} subtitle={mine.terms.address}>
      {canFillIn ? (
        <MyPart mine={mine} token={token} />
      ) : (
        <WhereItStands mine={mine} token={token} onChange={show} />
      )}
      <PolicyLinks className="after-list" />
    </PublicPage>
  );
}

function titleFor({ me, others, status, isOpen }: MyApplication): string {
  if (status === 'yes') return t`It’s a yes`;
  if (status === 'no') return t`It’s a no this time`;
  if (status === 'taken_back') return t`Taken back`;
  if (me.signedAt === null) return isOpen ? t`Your part of the application` : t`Not for rent anymore`;
  return others.every(({ isDone }) => isDone) ? t`Your application is in` : t`Your part is in`;
}

interface PartProps {
  mine: MyApplication;
  token: string;
}

function MyPart({ mine, token }: PartProps) {
  const navigate = useNavigate();
  const { me, others, terms, contact } = mine;
  const [{ own, part }, setDraft] = useState(() =>
    keptDraft(token, { own: newLink(), part: emptyPart(me.name) }),
  );
  const change = (next: typeof part) => {
    const draft = { own, part: next };
    setDraft(draft);
    keepDraft(token, draft);
  };
  const starter = others.find(({ isDone }) => isDone) ?? others[0];
  return (
    <>
      <p className="lead">
        {starter
          ? t`${starter.name} applied for this home with you. Each adult fills in their own part, and nobody else in your group sees yours.`
          : t`Each adult fills in their own part.`}
      </p>
      <ApplicantForm
        rules={terms}
        contact={contact}
        part={part}
        onPart={change}
        group={null}
        onSend={async (signature) => {
          await myApplication.finish(token, own, partToSend(part, signature));
          dropDraft(token);
          navigate(`/application/${own}`, { replace: true });
        }}
      />
    </>
  );
}

interface StandsProps {
  mine: MyApplication;
  token: string;
  onChange: (mine: MyApplication) => void;
}

function WhereItStands({ mine, token, onChange }: StandsProps) {
  const { me, status, terms } = mine;
  return (
    <>
      <div className="lead">
        <Words mine={mine} />
      </div>
      {status === 'waiting' && mine.isOpen && <PassOn mine={mine} />}
      {me.paper && me.signedAt && (
        <Section title={t`What you signed`}>
          <details className="more">
            <summary>{t`Read it again`}</summary>
            <PaperSheet paper={me.paper} signers={[signedLine(me)]} />
          </details>
          <div className="form-actions after">
            <SavePdf
              paper={me.paper}
              name={`Rental application, ${me.name}.pdf`}
              signatures={[signedPdf(me)]}
              className="button quiet"
            />
            {status === 'waiting' && (
              <Confirm
                label={t`Take it back`}
                question={t`Take back your application?`}
                yes={t`Take it back`}
                onYes={async () => onChange(await myApplication.takeBack(token))}
              >
                {mine.others.length > 0
                  ? t`It ends for all of you. ${terms.landlord} sees that you took it back.`
                  : t`${terms.landlord} sees that you took it back. If you change your mind, apply again.`}
              </Confirm>
            )}
          </div>
        </Section>
      )}
    </>
  );
}

function Words({ mine }: { mine: MyApplication }): ReactNode {
  const { status, terms, answerBy, contact, isOpen, me } = mine;
  const reach = contact && <p>{tx`Questions? ${<strong>{contact}</strong>}`}</p>;
  if (status === 'yes') {
    return (
      <>
        <p>{t`${terms.landlord} would like to rent you this home. The lease comes next, and the home is yours once everyone has signed it.`}</p>
        {reach}
      </>
    );
  }
  if (status === 'no') return <p>{t`The reason is in the email that you got.`}</p>;
  if (status === 'taken_back') return <p>{t`Nobody decides on it anymore.`}</p>;
  if (me.signedAt === null || (answerBy === null && !isOpen)) {
    return <p>{t`It went off the market before everyone was done.`}</p>;
  }
  if (answerBy === null) return <p>{t`It counts once the others have done their part, too.`}</p>;
  return (
    <>
      <p>{t`${terms.landlord} has it, and answers by ${longDate(answerBy)}. The answer comes by email.`}</p>
      {reach}
    </>
  );
}

/** The first of them passes the links on, so ypuf never writes to an address that a stranger typed for somebody else. */
function PassOn({ mine }: { mine: MyApplication }) {
  const waiting = mine.others.filter(({ isDone }) => !isDone);
  if (waiting.length === 0) return null;
  const canShare = typeof navigator.share === 'function';
  return (
    <Section title={t`Still to do`}>
      <ul className="rows">
        {waiting.map(({ name, link }) => (
          <li key={name} className="row">
            <span className="grow">
              <span className="name">{name}</span>
              <span className="soft">
                {link ? t`Send them their own link. Or open it here, and let them type.` : t`Not done yet`}
              </span>
            </span>
            {link && (
              <span className="row-actions">
                {canShare && (
                  <button
                    type="button"
                    className="button"
                    onClick={() => navigator.share({ url: link }).catch(() => {})}
                  >
                    {t`Send it to ${firstName(name)}`}
                  </button>
                )}
                <CopyText text={link} label={t`Copy the link`} />
                <a className="text-button" href={link}>
                  {t`Open it here`}
                </a>
              </span>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}
