import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { placeWords } from '../../shared/buildings.ts';
import { dayName, listOf, localDate } from '../../shared/format.ts';
import { dollars, fromCents } from '../../shared/money.ts';
import { texasLaw } from '../../shared/papers/paper.ts';
import { caseFacts, exhibitsFor } from '../../shared/papers/proof.ts';
import {
  depositSums,
  isInTexas,
  PROOF_CASES,
  PROOF_PARTS,
  type Proof,
  type ProofCase,
  type ProofGap,
  type ProofPart,
  proofGaps,
  USUAL_PARTS,
} from '../../shared/proof.ts';
import { walkMoment } from '../../shared/signing.ts';
import { plural, t } from '../../shared/translate.ts';
import { ApiError } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import type { MadeProof } from '../proof.ts';
import { namesOf } from '../rent.ts';
import { tx } from '../rich.tsx';
import { pdfNameFor, savePdf } from '../save-pdf.ts';
import { Problem } from '../ui/Field.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { Failed } from './Failed.tsx';
import './proof.css';

const CASES: Record<ProofCase, string> = {
  rent: t`They don’t pay`,
  leaving: t`They have to leave`,
  deposit: t`The deposit`,
};

const isCase = (value: string | null): value is ProofCase => PROOF_CASES.includes(value as ProofCase);

export function ProofPage() {
  const { leaseId = '' } = useParams();
  const [params] = useSearchParams();
  const asked = params.get('about');
  const about = isCase(asked) ? asked : 'rent';
  const [isMaking, setMaking] = useState(false);
  const { data, error, reload } = useRead('get_proof', { leaseId, today: localDate(new Date()) });
  if (error && !data) return <Failed error={error} onRetry={reload} />;
  const back = { to: `/leases/${leaseId}`, label: t`The lease` };
  if (!data)
    return (
      <Page title={t`The proof folder`} back={back}>
        {null}
      </Page>
    );
  const { proof } = data;
  return (
    <Page
      title={t`The proof folder`}
      subtitle={`${namesOf(proof.tenants)}, ${placeWords(proof.place)}`}
      back={back}
    >
      <p className="proof-lead">{t`One PDF for the judge, with only what your records say. What is it about?`}</p>
      <nav className="proof-cases" aria-label={t`What it is about`}>
        {PROOF_CASES.map((one) => (
          <Link
            key={one}
            to={`?about=${one}`}
            replace
            aria-current={one === about || undefined}
            aria-disabled={isMaking || undefined}
            onClick={(event) => {
              if (isMaking) event.preventDefault();
            }}
          >
            {CASES[one]}
          </Link>
        ))}
      </nav>
      <div className="columns">
        <div>
          <Gaps proof={proof} about={about} />
          <Folder key={about} proof={proof} about={about} onMaking={setMaking} />
        </div>
        <div>
          <ForTheForm proof={proof} about={about} />
          <GoodToKnow proof={proof} about={about} />
        </div>
      </div>
    </Page>
  );
}

interface PartProps {
  proof: Proof;
  about: ProofCase;
}

/** Where on the website each part is filled in. */
const placeOfPart = ({ part, leaseId }: ProofGap, { propertyId }: Proof): string =>
  ({
    owners: `/properties/${propertyId}/edit`,
    lease: `/leases/${leaseId}#papers`,
    rent: `/leases/${leaseId}`,
    notices: `/leases/${leaseId}#notices`,
    messages: `/leases/${leaseId}#messages`,
    rooms: `/leases/${leaseId}/rooms`,
    deposit: `/leases/${leaseId}`,
    repairs: '/repairs',
  })[part];

function Gaps({ proof, about }: PartProps) {
  const gaps = proofGaps(proof, about);
  return (
    <Section title={t`Before you go`}>
      {gaps.length === 0 ? (
        <p>{t`Nothing is missing, as far as ypuf can tell.`}</p>
      ) : (
        <ul className="rows">
          {gaps.map((gap) => (
            <li key={gap.text} className="row">
              <span className="grow">{gap.text}</span>
              <Link to={placeOfPart(gap, proof)}>{t`Look`}</Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

const PART_TITLES: Record<Exclude<ProofPart, 'lease'>, string> = {
  rent: t`Rent, line by line`,
  notices: t`The notice, and how they got it`,
  messages: t`What you wrote them`,
  rooms: t`The rooms, before and after`,
  deposit: t`The deposit`,
  repairs: t`Repairs`,
};

/** What is in it. Null when there is nothing to put in. */
function inPart(part: Exclude<ProofPart, 'lease'>, proof: Proof): string | null {
  const { history, notices, messages, rooms, deposit, repairs, today } = proof;
  const photos = rooms.reduce((sum, room) => sum + room.in.photos.length + room.out.photos.length, 0);
  switch (part) {
    case 'rent':
      if (history.lines.length === 0) return null;
      return history.unpaidCents > 0
        ? t`${dollars(fromCents(history.unpaidCents))} open today`
        : t`Nothing is open`;
    case 'notices':
      return notices.length === 0 ? null : listOf(notices.map(({ givenOn }) => dayName(givenOn, today)));
    case 'messages':
      return messages.length === 0 ? null : plural(messages.length, 'message');
    case 'rooms':
      if (rooms.length === 0) return null;
      return `${plural(rooms.length, 'room')}, ${plural(photos, 'photo')}`;
    case 'deposit':
      if (deposit === null) return null;
      return deposit.settledOn === null ? t`Not settled yet` : t`${dollars(depositSums(deposit).kept)} kept`;
    case 'repairs':
      return repairs.length === 0 ? null : plural(repairs.length, 'repair');
  }
}

/**
 * The walk-through is only about what broke, so a case about rent goes without it. A photo can be of anything, so it
 * only goes in by itself when there is no other paper.
 */
function usualFiles({ files }: Proof, about: ProofCase): string[] {
  const papers = files.filter(({ kind }) => kind === 'document');
  return (papers.length > 0 ? papers : files)
    .filter(({ signed }) => about === 'deposit' || walkMoment(signed) === null)
    .map(({ id }) => id);
}

function Folder({ proof, about, onMaking }: PartProps & { onMaking: (isMaking: boolean) => void }) {
  const [parts, setParts] = useState<ReadonlySet<ProofPart>>(() => new Set(USUAL_PARTS[about]));
  // Only what the owner changed, because a file that they just added can show up a moment later.
  const [changed, setChanged] = useState<ReadonlyMap<string, boolean>>(new Map());
  const usual = usualFiles(proof, about);
  const fileIds = new Set(
    proof.files.map(({ id }) => id).filter((id) => changed.get(id) ?? usual.includes(id)),
  );
  const [step, setStep] = useState(0);
  const [made, setMade] = useState<Omit<MadeProof, 'bytes'> | null>(null);
  const isOpen = useRef(false);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);
  const exhibits = exhibitsFor(proof, parts, fileIds);
  const save = useAction(
    async () => {
      setMade(null);
      onMaking(true);
      try {
        await savePdf(pdfNameFor('Records of a tenancy', proof.address), async (fonts) => {
          const { makeProof } = await import('../proof.ts');
          const { bytes, ...result } = await makeProof(proof, about, exhibits, fonts, setStep);
          // Without this page, nobody would hear what isn't in it.
          if (!isOpen.current) throw new ApiError('unavailable', t`The PDF wasn’t saved. Make it again.`);
          setMade(result);
          return bytes;
        });
      } finally {
        onMaking(false);
      }
    },
    async () => {},
  );
  const togglePart = (part: ProofPart) =>
    setParts(parts.has(part) ? new Set([...parts].filter((one) => one !== part)) : new Set([...parts, part]));
  const pick = (
    key: string,
    isPicked: boolean,
    onPick: () => void,
    title: ReactNode,
    words: string | null,
  ) => (
    <li key={key}>
      <label className="proof-pick">
        <input
          type="checkbox"
          checked={isPicked}
          disabled={save.isBusy}
          onChange={() => {
            setMade(null);
            onPick();
          }}
        />
        <span className="name">{title}</span>
        {words && <span className="soft">{words}</span>}
      </label>
    </li>
  );
  return (
    <Section title={t`What goes in`}>
      <ul className="rows">
        {proof.files.map(({ id, name }) =>
          pick(
            id,
            fileIds.has(id),
            () => setChanged(new Map([...changed, [id, !fileIds.has(id)]])),
            name,
            null,
          ),
        )}
        {PROOF_PARTS.filter((part) => part !== 'lease').map((part) => {
          const words = inPart(part, proof);
          return (
            words !== null && pick(part, parts.has(part), () => togglePart(part), PART_TITLES[part], words)
          );
        })}
      </ul>
      <div className="form-actions after">
        <button
          type="button"
          className="button"
          disabled={save.isBusy || exhibits.length === 0}
          onClick={() => save.run()}
        >
          {save.isBusy ? t`Putting it together, ${step + 1} of ${exhibits.length}…` : t`Make the PDF`}
        </button>
      </div>
      <Problem error={save.error} />
      <div role="status" className="proof-made">
        {made && <Made made={made} />}
      </div>
    </Section>
  );
}

function Made({ made: { pages, lost, hasMarks } }: { made: Omit<MadeProof, 'bytes'> }) {
  return (
    <>
      <p>{t`It’s in your downloads, ${plural(pages, 'page')} long. Read all of it before anyone else does.`}</p>
      {lost.length > 0 && (
        <p className="problem">{t`ypuf couldn’t open these, so they aren’t in it: ${listOf(lost)}.`}</p>
      )}
      {hasMarks && (
        <p className="hint">{t`Where it says [?], somebody used a symbol that the PDF can’t show, such as a smiley.`}</p>
      )}
    </>
  );
}

/** In English, because that is how it goes into the form. */
function ForTheForm({ proof, about }: PartProps) {
  if (about === 'deposit' || !isInTexas(proof)) return null;
  const facts = caseFacts(proof, about);
  if (facts.length === 0) return null;
  return (
    <Section title={t`What the court form asks`} className="proof-form">
      <dl className="facts" lang="en">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="hint">{t`It also wants the name of everyone on the lease, and whether any of them is in the military.`}</p>
    </Section>
  );
}

function GoodToKnow({ proof, about }: PartProps) {
  const { cite, url } = texasLaw('24.004');
  return (
    <Section title={t`Good to know`}>
      <ul className="proof-tips">
        <li>{t`Court papers are public, and the other side gets a copy. Look for bank, Social Security, and driver’s license numbers, and cross them out first.`}</li>
        <li>{t`Print three: one for the judge, one for them, and one for you.`}</li>
        {about !== 'deposit' && isInTexas(proof) && (
          <li>
            {tx`You file in the justice court of the precinct that the home is in. ${(
              <a href={url} target="_blank" rel="noreferrer" className="soft">
                {cite}
              </a>
            )}`}
          </li>
        )}
        <li>{t`ypuf only puts your records in order. It isn’t a lawyer, and it can’t say who is right.`}</li>
      </ul>
    </Section>
  );
}
