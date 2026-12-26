import { useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { localDate } from '../../shared/format.ts';
import { bookletFor, mayBeLease } from '../../shared/lead.ts';
import {
  emptyBoxes,
  type FactId,
  filledBoxes,
  knownFacts,
  marksFor,
  type OwnPaperDetail,
  type OwnQuestion,
  ownQuestions,
  peopleOn,
  signaturePage,
  TICKED,
} from '../../shared/own-papers.ts';
import type { Answers } from '../../shared/papers/paper.ts';
import { t } from '../../shared/translate.ts';
import { useAccount, useRole } from '../account.tsx';
import { ApiError, op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { answersBefore, keepAnswers } from '../paper-answers.ts';
import type { PdfPage } from '../pdf-viewer.ts';
import { pdfNameFor, savePdf } from '../save-pdf.ts';
import { AboutSelect } from '../ui/AboutSelect.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { fileUrl } from '../ui/FileThumb.tsx';
import { MarkSpots } from '../ui/MarkSpots.tsx';
import { PaperSheet } from '../ui/PaperSheet.tsx';
import { isTooLong, PdfInk } from '../ui/PdfInk.tsx';
import { PdfPages } from '../ui/PdfPages.tsx';
import { Section } from '../ui/Section.tsx';
import { SendToSign } from '../ui/SendToSign.tsx';
import { Page } from '../ui/Shell.tsx';
import { Failed } from './Failed.tsx';
import './own-paper.css';

/** A PDF of the owner's own, filled in for one rental, to save or to send out. */
export function OwnPaperPage() {
  const { ownPaperId = '' } = useParams();
  const [params] = useSearchParams();
  const about = {
    leaseId: params.get('lease') ?? undefined,
    propertyId: params.get('property') ?? undefined,
    unitId: params.get('unit') ?? undefined,
  };
  const today = localDate(new Date());
  const { data: own, error, reload } = useRead('get_own_paper', { ownPaperId, ...about, today });
  if (error && !own) return <Failed error={error} onRetry={reload} />;
  const where = about.leaseId ?? about.unitId ?? about.propertyId ?? '';
  return (
    <Page title={own?.name ?? t`A paper of your own`} back={{ to: '/papers', label: t`Papers` }}>
      {own && (
        <>
          <div className="toolbar own-about">
            <AboutSelect clusterId={own.clusterId} today={today} />
          </div>
          <FillIn key={`${own.id} ${where}`} own={own} about={about} where={where} />
        </>
      )}
    </Page>
  );
}

interface FillInProps {
  own: OwnPaperDetail;
  about: Record<string, string | undefined>;
  where: string;
}

function FillIn({ own, about, where }: FillInProps) {
  const { id: ownPaperId, clusterId, name, fileId, boxes, facts } = own;
  const { user } = useAccount();
  const { canWrite } = useRole(clusterId);
  const key = `${user.id} ${ownPaperId} ${where}`;
  const [typed, setTyped] = useState<Answers>(() => answersBefore(key));
  const type = (question: string, answer: string) => {
    const next = { ...typed, [question]: answer };
    setTyped(next);
    keepAnswers(key, next);
  };
  const people = peopleOn(facts, typed);
  const known = knownFacts(facts, people);
  const questions = ownQuestions(boxes, known);
  const filled = filledBoxes(boxes, known, typed);
  const marks = marksFor(boxes, people);
  const end = signaturePage(name, people, marks);
  const empty = emptyBoxes(boxes, known, typed);
  const [pages, setPages] = useState<PdfPage[]>([]);
  const tooLong = filled.filter((box) => {
    const page = pages[box.page];
    return page !== undefined && isTooLong(box, page);
  });
  const { search } = useLocation();
  const change = `/papers/own/${ownPaperId}/boxes${search}`;
  if (fileId === null) return <p>{t`The PDF of this paper isn’t back from the backup yet.`}</p>;
  if (boxes.length === 0 && canWrite) {
    return (
      <div className="own-start">
        <p className="lead">{t`Say once what goes where on it, and ypuf fills it in for every tenant.`}</p>
        <Link to={change} className="button">
          {t`Place the boxes`}
        </Link>
      </div>
    );
  }
  const signatories = [
    ...people.tenants.map((one) => ({ name: one, role: 'Tenant' as const })),
    ...people.landlords.map((one) => ({ name: one, role: 'Landlord' as const })),
  ];
  return (
    <div className="own-desk">
      <div>
        <Section title={t`Who signs`}>
          <div className="own-questions">
            <Names
              label={t`Tenants`}
              value={typed.tenants ?? people.tenants.join('\n')}
              onType={(names) => type('tenants', names)}
            />
            <Names
              label={t`Landlord`}
              value={typed.landlords ?? people.landlords.join('\n')}
              onType={(names) => type('landlords', names)}
            />
          </div>
        </Section>
        {questions.length > 0 && (
          <Section title={t`Fill it in`}>
            <div className="own-questions">
              {questions.map((question) => (
                <Ask
                  key={question.id}
                  question={question}
                  value={typed[question.id] ?? question.usual}
                  onType={(answer) => type(question.id, answer)}
                />
              ))}
            </div>
          </Section>
        )}
        {canWrite && (
          <p className="own-change">
            <Link to={change}>{t`Change what goes where`}</Link>
          </p>
        )}
      </div>
      <div>
        <div className="own-actions">
          <SaveOwn
            fileName={pdfNameFor(name, known.address)}
            fileId={fileId}
            fill={async (bytes, fonts) =>
              (await import('../../shared/papers/own-pdf.ts')).fillPdf(bytes, filled, fonts)
            }
          />
          {empty > 0 && (
            <span className="soft" role="status">
              {empty === 1 ? t`1 box stays empty` : t`${empty} boxes stay empty`}
            </span>
          )}
        </div>
        <div role="status">
          {tooLong.map(({ text }) => (
            <p key={text} className="problem">
              {t`“${text.slice(0, 40)}” is too long for its box. Write less, or make the box bigger.`}
            </p>
          ))}
        </div>
        {canWrite && (
          <SendToSign
            key={signatories.map((one) => one.name).join()}
            people={signatories}
            tenants={facts.tenants}
            booklet={bookletFor({ paper: 'own', title: name }, facts)}
            {...(mayBeLease(name, facts) && {
              hint: t`Is this the lease? Then put “lease” in its name, and EPA’s booklet about lead goes along. Tenants of a home from before 1978 need it.`,
            })}
            missing={
              where === ''
                ? t`Pick the tenants above first, so ypuf knows who signs.`
                : people.tenants.length === 0
                  ? t`Type the names of the tenants first, because they sign it.`
                  : null
            }
            onSend={(emails) =>
              op('send_own_paper', { clusterId, ownPaperId, ...about, answers: typed, emails })
            }
          />
        )}
        <PdfPages url={fileUrl(fileId)} onOpen={(pdf) => setPages(pdf.pages)}>
          {(index, page) => (
            <>
              <PdfInk index={index} page={page} filled={filled} />
              <MarkSpots index={index} marks={marks} />
            </>
          )}
        </PdfPages>
        {end.blocks.length > 0 && <PaperSheet paper={end} />}
      </div>
    </div>
  );
}

interface NamesProps {
  label: string;
  value: string;
  onType: (names: string) => void;
}

function Names({ label, value, onType }: NamesProps) {
  return (
    <Field label={label} hint={t`One on each line`}>
      {(ids) => <textarea {...ids} rows={2} value={value} onChange={(event) => onType(event.target.value)} />}
    </Field>
  );
}

interface AskProps {
  question: OwnQuestion;
  value: string;
  onType: (answer: string) => void;
}

/** Two of these fit beside each other. */
const SHORT: string[] = [
  'city',
  'zip',
  'rent',
  'deposit',
  'dueDay',
  'startsOn',
  'endsOn',
  'today',
] satisfies FactId[];

function Ask({ question: { id, label, isTick }, value, onType }: AskProps) {
  if (isTick) {
    return (
      <label className="check">
        <input
          type="checkbox"
          checked={value === TICKED}
          onChange={(event) => onType(event.target.checked ? TICKED : '')}
        />
        {label}
      </label>
    );
  }
  return (
    <div className={SHORT.includes(id) ? '' : 'wide'}>
      <Field label={label}>
        {(ids) => (
          <input {...ids} maxLength={1000} value={value} onChange={(event) => onType(event.target.value)} />
        )}
      </Field>
    </div>
  );
}

interface SaveOwnProps {
  fileName: string;
  fileId: string;
  fill: (bytes: Uint8Array, fonts: Parameters<Parameters<typeof savePdf>[1]>[0]) => Promise<Uint8Array>;
}

function SaveOwn({ fileName, fileId, fill }: SaveOwnProps) {
  const save = useAction(async () => {
    const response = await fetch(fileUrl(fileId));
    if (!response.ok) throw new ApiError('unavailable', t`The PDF didn’t load. Reload the page.`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    await savePdf(fileName, (fonts) => fill(bytes, fonts));
  });
  return (
    <>
      <button type="button" className="button" disabled={save.isBusy} onClick={() => save.run()}>
        {save.isBusy ? t`One moment…` : t`Save as PDF`}
      </button>
      <Problem error={save.error} />
    </>
  );
}
