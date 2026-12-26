import { type ReactNode, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  APPLICANT_CHECKS,
  type ApplicantCheck,
  type ApplicationAnswer,
  type ApplicationDetail,
  applicantNames,
  isTooLate,
  noLetter,
  REASON_LABELS,
  REASONS,
  type Reason,
  SMARTMOVE,
  yesLetter,
} from '../../shared/applying.ts';
import { placeWords } from '../../shared/buildings.ts';
import { longDate } from '../../shared/dates.ts';
import { dayName, dayOf, localDate, timeOfDay } from '../../shared/format.ts';
import { firstNamesOf } from '../../shared/letters.ts';
import { texasLaw } from '../../shared/papers/paper.ts';
import { say, t } from '../../shared/translate.ts';
import { useAccount } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { newLeasePath } from '../links.ts';
import { houseOf, useHomes } from '../properties.ts';
import { phoneLink } from '../repairs.ts';
import { tx } from '../rich.tsx';
import { Rules } from '../ui/ApplicantForm.tsx';
import { incomeWords, standingWords } from '../ui/Applications.tsx';
import { Confirm } from '../ui/Confirm.tsx';
import { CopyText } from '../ui/CopyText.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { PaperSheet } from '../ui/PaperSheet.tsx';
import { SavePdf } from '../ui/SavePdf.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { signedLine, signedPdf } from '../ui/signed-application.ts';
import { Failed } from './Failed.tsx';
import './application.css';

type OneApplicant = ApplicationDetail['applicants'][number];

const firstName = (name: string): string => firstNamesOf([{ name, email: null, phone: null }]);

export function ApplicationPage() {
  const { applicationId = '' } = useParams();
  const { data: application, error, reload } = useRead('get_application', { applicationId });
  const { homes } = useHomes();
  if (!application) {
    return error ? <Failed error={error} onRetry={reload} /> : <Page title={t`Application`}>{null}</Page>;
  }
  const home = homes?.find(({ id }) => id === application.propertyId);
  const isWaiting = application.status === 'waiting' && application.finishedAt !== null;
  return (
    <Page
      title={applicantNames(application.applicants)}
      subtitle={placeWords(application.place)}
      back={{ to: `/listings/${application.listingId}#applications`, label: t`Listing` }}
      {...(home && { house: houseOf(home) })}
      isAwake={isWaiting}
    >
      <OneApplication application={application} />
    </Page>
  );
}

function OneApplication({ application }: { application: ApplicationDetail }) {
  const { id: applicationId, applicants, listingId, terms, place } = application;
  const navigate = useNavigate();
  const today = localDate(new Date());
  return (
    <div className="application">
      <WhereItStands application={application} today={today} />
      <Section title={t`At a glance`}>
        <div className="application-both">
          <Facts application={application} today={today} />
          <details className="more">
            <summary>{t`How you choose`}</summary>
            <Rules rules={terms} />
          </details>
        </div>
      </Section>
      {applicants.map((applicant) => (
        <OnePerson key={applicant.id} applicant={applicant} application={application} today={today} />
      ))}
      <p>
        <Confirm
          label={t`Delete this application`}
          question={t`Delete the application of ${applicantNames(applicants)}?`}
          yes={t`Delete it`}
          onYes={async () => {
            await op('delete_application', { applicationId });
            navigate(`/listings/${listingId}`, { replace: true });
          }}
        >
          {t`Everything they wrote for ${place} will be gone for good. Better keep it: it shows that you treated everybody the same. ypuf deletes it by itself after 2 years.`}
        </Confirm>
      </p>
    </div>
  );
}

const CALL = texasLaw('92.353');

function WhereItStands({ application, today }: { application: ApplicationDetail; today: string }) {
  const { status, finishedAt, answerBy, answeredAt, propertyId, unitId, id, isPast } = application;
  const [answering, setAnswering] = useState<'yes' | 'no' | null>(null);
  const left = useAction(() => op('answer_application', { applicationId: id, answer: 'left' }));
  if (answering) {
    return <Answer application={application} answer={answering} onClose={() => setAnswering(null)} />;
  }
  const theyLeft = (
    <button type="button" className="text-button" disabled={left.isBusy} onClick={() => left.run()}>
      {t`They don’t want it anymore`}
    </button>
  );
  if (status === 'yes' && answeredAt) {
    const lease = `${newLeasePath(propertyId, unitId)}&application=${id}`;
    return (
      <div className="application-stands">
        <p>{t`You said yes on ${longDate(dayOf(answeredAt))}, and the ad is off the sign.`}</p>
        <div className="form-actions after">
          <Link to={lease} className="button">
            {t`Add the lease`}
          </Link>
          {theyLeft}
        </div>
        <Problem error={left.error} />
        <OthersInLine application={application} today={today} />
      </div>
    );
  }
  if (status !== 'waiting') {
    return (
      <div className="application-stands">
        <p>{standingWords(application, today)}.</p>
      </div>
    );
  }
  if (finishedAt === null || answerBy === null) {
    return (
      <div className="application-stands">
        <p>
          {t`${standingWords(application, today)}.`}{' '}
          {!isPast && t`It counts once all of them have done their part.`}
        </p>
      </div>
    );
  }
  return (
    <div className="application-stands">
      <p>
        {t`${standingWords(application, today)}.`}{' '}
        {isPast
          ? t`The law took it as a no after 7 days.`
          : isTooLate(finishedAt, today)
            ? t`The 7 days are over, so the law takes it as a no. You can still ask them.`
            : t`After that, the law takes it as a no.`}{' '}
        <a href={texasLaw('92.352').url} target="_blank" rel="noreferrer" className="soft">
          {say(texasLaw('92.352').cite ?? '')}
        </a>
      </p>
      <div className="form-actions after">
        {!isPast && (
          <button type="button" className="button" onClick={() => setAnswering('yes')}>
            {t`Say yes`}
          </button>
        )}
        <button type="button" className="button quiet" onClick={() => setAnswering('no')}>
          {t`Say no`}
        </button>
        {theyLeft}
      </div>
      <Problem error={left.error} />
      <OthersInLine application={application} today={today} />
    </div>
  );
}

/** Whoever came before them has the first right to the home, and whoever comes after still needs an answer. */
function OthersInLine({ application, today }: { application: ApplicationDetail; today: string }) {
  const { clusterId, listingId, id, turn, status } = application;
  const { data } = useRead('list_applications', { clusterId, listingId });
  const others = data?.filter((one) => one.id !== id && one.turn !== null) ?? [];
  const before = others.filter((one) => turn !== null && (one.turn ?? 0) < turn);
  const shown = status === 'yes' ? others : before;
  if (shown.length === 0) return null;
  return (
    <div className="after">
      <p>
        {status === 'yes'
          ? t`These people still wait for an answer:`
          : t`These people came first. If they meet what you wrote down, they get the home:`}
      </p>
      <ul className="rows">
        {shown.map((one) => (
          <li key={one.id} className="row">
            <span className="grow">
              <Link to={`/applications/${one.id}`} className="name">
                {applicantNames(one.applicants)}
              </Link>
              <span className="soft">{standingWords(one, today)}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Facts({ application, today }: { application: ApplicationDetail; today: string }) {
  const { group, finishedAt } = application;
  const facts: [string, ReactNode][] = [
    [t`Income`, incomeWords(application) ?? t`Not all of it is in yet`],
    [t`How many people`, String(group.people)],
    [t`Moving in`, group.moveInOn === null ? t`Any day` : dayName(group.moveInOn, today)],
    [t`Pets`, group.pets ?? t`None`],
    ...(finishedAt === null
      ? []
      : ([[t`Finished`, `${dayName(dayOf(finishedAt), today)}, ${timeOfDay(finishedAt)}`]] satisfies [
          string,
          ReactNode,
        ][])),
  ];
  return (
    <dl className="facts">
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

interface PersonProps {
  applicant: OneApplicant;
  application: ApplicationDetail;
  today: string;
}

function OnePerson({ applicant, application, today }: PersonProps) {
  const { name, email, phone, paper, about } = applicant;
  if (about === null) {
    return (
      <Section title={name}>
        <p className="nothing">{t`Not done yet. ${firstName(application.applicants[0]?.name ?? '')} has the link to pass on.`}</p>
      </Section>
    );
  }
  return (
    <Section title={application.applicants.length === 1 ? t`Before you decide` : name}>
      <p className="application-reach">
        {phone && <a href={phoneLink(phone)}>{phone}</a>}
        {email && <a href={`mailto:${email}`}>{email}</a>}
      </p>
      {application.status === 'waiting' && (
        <ul className="rows application-checks">
          {APPLICANT_CHECKS.map((what) => (
            <Check key={what} what={what} applicant={applicant} application={application} today={today} />
          ))}
        </ul>
      )}
      {paper && (
        <details className="more">
          <summary>{t`Read what ${firstName(name)} wrote`}</summary>
          <div className="form-actions application-save">
            <SavePdf
              paper={paper}
              name={`Rental application, ${name}.pdf`}
              signatures={[signedPdf(applicant)]}
              className="button quiet"
            />
          </div>
          <PaperSheet paper={paper} signers={[signedLine(applicant)]} />
        </details>
      )}
    </Section>
  );
}

const CHECKS: Record<ApplicantCheck, string> = {
  id: t`Looked at their ID`,
  income: t`Saw proof of the income`,
  landlord: t`Talked to their landlord`,
  report: t`Read the screening report`,
};

function Check({ what, applicant, application, today }: PersonProps & { what: ApplicantCheck }) {
  const { id: applicantId, checks } = applicant;
  const on = checks[what];
  const check = useAction((day: string | null) => op('check_applicant', { applicantId, what, on: day }));
  return (
    <li>
      <div className="row">
        <label className="application-check">
          <input
            type="checkbox"
            checked={on !== undefined}
            disabled={check.isBusy}
            onChange={(event) => check.run(event.target.checked ? today : null)}
          />
          <span className={on === undefined ? 'name' : 'soft'}>{CHECKS[what]}</span>
        </label>
        {on !== undefined && <span className="soft">{dayName(on, today)}</span>}
        {on === undefined && (
          <span className="soft application-how">
            <HowTo what={what} applicant={applicant} application={application} />
          </span>
        )}
      </div>
      <Problem error={check.error} />
    </li>
  );
}

function HowTo({
  what,
  applicant,
  application,
}: Omit<PersonProps, 'today'> & { what: ApplicantCheck }): ReactNode {
  const { about, email, name } = applicant;
  if (what === 'id') return t`Only look at it. Don’t keep a copy.`;
  if (what === 'income') return about && t`They wrote: ${about.incomeFrom}`;
  if (what === 'landlord') {
    if (!about?.landlord) return t`They wrote that they have none.`;
    const { clusterId, propertyId, unitId } = application;
    const questions = new URLSearchParams({
      cluster: clusterId,
      property: propertyId,
      ...(unitId && { unit: unitId }),
      to: about.landlord,
      applicant: name,
      rented: about.address,
    });
    return tx`${about.landlord}. ${<Link to={`/papers/rental_history?${questions}`}>{t`Ten questions to ask`}</Link>}`;
  }
  return (
    <>
      {tx`A service asks them for their Social Security number, and never shows it to you. ${(
        <a href={SMARTMOVE.url} target="_blank" rel="noreferrer">
          SmartMove
        </a>
      )} only needs their email.`}{' '}
      {email && <CopyText text={email} label={t`Copy the email`} />}
    </>
  );
}

interface AnswerProps {
  application: ApplicationDetail;
  answer: 'yes' | 'no';
  onClose: () => void;
}

/** Reasons that usually come from a screening report. */
const FROM_REPORT: Reason[] = ['credit', 'criminal'];

function Answer({ application, answer, onClose }: AnswerProps) {
  const { user } = useAccount();
  const { applicants, terms, id: applicationId, answerBy, isTaken } = application;
  const [because, setBecause] = useState<Reason | ''>(isTaken ? 'taken' : '');
  const [words, setWords] = useState('');
  const [about, setAbout] = useState<string[]>([]);
  const [company, setCompany] = useState(SMARTMOVE.company);
  const [score, setScore] = useState('');
  const own = words.trim() || undefined;
  const reports = about.map((applicantId) => ({
    applicantId,
    company: company.trim(),
    ...(score.trim() && { score: score.trim() }),
  }));
  const details: ApplicationAnswer | null =
    answer === 'yes'
      ? { answer, words: own }
      : because === ''
        ? null
        : { answer, because, words: own, reports };
  const send = useAction(async () => {
    await op('answer_application', { applicationId, ...details });
    onClose();
  });
  const from = { terms, sender: user.name || user.email };
  const letters =
    details === null
      ? []
      : applicants.map((one) => ({
          to: one,
          letter:
            details.answer === 'yes' ? yesLetter(from, [one], details.words) : noLetter(from, one, details),
        }));
  const pick = (reason: Reason) => {
    setBecause(reason);
    setAbout(FROM_REPORT.includes(reason) && applicants[0] ? [applicants[0].id] : []);
  };
  // The same for all of them, unless a report is only about one.
  const shown = letters.filter(
    ({ letter }, i) =>
      i === 0 || letter.body.split('\n\n').length !== letters[0]?.letter.body.split('\n\n').length,
  );
  return (
    <form
      className="form narrow application-answer"
      onSubmit={(event) => {
        event.preventDefault();
        void send.run();
      }}
    >
      <h2>{answer === 'yes' ? t`Say yes` : t`Say no`}</h2>
      {answer === 'no' && (
        <fieldset className="options">
          <legend>{t`Which point is it?`}</legend>
          {REASONS.filter((reason) => reason !== 'taken' || isTaken).map((reason) => (
            <label key={reason}>
              <input
                type="radio"
                name="because"
                required
                checked={because === reason}
                onChange={() => pick(reason)}
              />
              {REASON_LABELS[reason]}
            </label>
          ))}
        </fieldset>
      )}
      {answer === 'no' && because !== '' && because !== 'taken' && (
        <fieldset className="application-report">
          <legend>{t`Did a screening report play a part? Whose?`}</legend>
          {applicants.map(({ id, name }) => (
            <label key={id} className="check">
              <input
                type="checkbox"
                checked={about.includes(id)}
                onChange={(event) =>
                  setAbout(event.target.checked ? [...about, id] : about.filter((one) => one !== id))
                }
              />
              {name}
            </label>
          ))}
          {about.length > 0 && (
            <div className="form">
              <Field
                label={t`Who made the report?`}
                hint={t`Name, address, and phone number. Federal law wants them in the letter.`}
              >
                {(ids) => (
                  <textarea
                    {...ids}
                    required
                    rows={2}
                    maxLength={300}
                    value={company}
                    onChange={(event) => setCompany(event.target.value)}
                  />
                )}
              </Field>
              <Field
                label={t`Did a credit score play a part?`}
                hint={t`Then copy it from the report: the score, the range it can have, its date, and what lowered it. Otherwise leave this empty.`}
              >
                {(ids) => (
                  <textarea
                    {...ids}
                    rows={2}
                    maxLength={500}
                    value={score}
                    onChange={(event) => setScore(event.target.value)}
                  />
                )}
              </Field>
            </div>
          )}
        </fieldset>
      )}
      <Field label={t`Anything to add?`} hint={t`You can leave this empty.`}>
        {(ids) => (
          <textarea
            {...ids}
            rows={2}
            maxLength={2000}
            value={words}
            onChange={(event) => setWords(event.target.value)}
          />
        )}
      </Field>
      {shown.map(({ to, letter }) => (
        <div key={to.id} className="application-letter" lang="en">
          <p className="name">{letter.subject}</p>
          <p>{letter.body}</p>
        </div>
      ))}
      <p>
        {answerBy !== null &&
          t`Call them, too. A call or a mailed letter by ${longDate(answerBy)} is what the law goes by.`}{' '}
        <a href={CALL.url} target="_blank" rel="noreferrer" className="soft">
          {say(CALL.cite ?? '')}
        </a>
      </p>
      <div className="form-actions">
        <button type="submit" className="button" disabled={send.isBusy}>
          {send.isBusy
            ? t`Sending…`
            : t`Email it to ${firstNamesOf(applicants.map(({ name }) => ({ name, email: null, phone: null })))}`}
        </button>
        <button type="button" className="text-button" onClick={onClose}>
          {t`Never mind`}
        </button>
      </div>
      <Problem error={send.error} />
    </form>
  );
}
