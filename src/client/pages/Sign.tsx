import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { longDate } from '../../shared/dates.ts';
import { dayOf } from '../../shared/format.ts';
import { HOME_TIME_ZONE } from '../../shared/report.ts';
import type { PaperToSign } from '../../shared/signing.ts';
import { t } from '../../shared/translate.ts';
import { ApiError, paperLink } from '../api.ts';
import { useAction } from '../data.ts';
import { useSky } from '../street/SkyProvider.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { MarkSpots } from '../ui/MarkSpots.tsx';
import { PaperSheet } from '../ui/PaperSheet.tsx';
import { PdfInk } from '../ui/PdfInk.tsx';
import { PdfPages } from '../ui/PdfPages.tsx';
import { PolicyLinks } from '../ui/PolicyLinks.tsx';
import { PublicPage } from '../ui/PublicPage.tsx';
import { SignForm } from '../ui/SignForm.tsx';
import '../ui/sign-form.css';
import './sign.css';

/** What a link in an email opens. Reading it changes nothing: only the button at the end does. */
export function SignPage() {
  const { token = '' } = useParams();
  const { standAt } = useSky();
  const [paper, setPaper] = useState<PaperToSign | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // Nobody signs a PDF that they couldn't see.
  const [canRead, setCanRead] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    paperLink.read(token).then(
      (found) => {
        if (!isCurrent) return;
        setPaper(found);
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
      <PublicPage title={t`Nothing to sign here`}>
        <p>{problem}</p>
      </PublicPage>
    );
  }
  if (!paper) return <PublicPage title={t`One moment`}>{null}</PublicPage>;
  return (
    <PublicPage title={titleFor(paper)} subtitle={t`From ${paper.from}`}>
      <div className="sign-page">
        <Standing paper={paper} token={token} />
        <ToRead key={paper.status} paper={paper} token={token} onOpen={() => setCanRead(true)} />
        {paper.isMyTurn && (
          <Turn paper={paper} token={token} canSign={canRead || !paper.marks} onDone={setPaper} />
        )}
      </div>
      <PolicyLinks className="after-list" />
    </PublicPage>
  );
}

/** The owner's own PDF stays as it is, and shows who signed where. */
function ToRead({ paper, token, onOpen }: { paper: PaperToSign; token: string; onOpen: () => void }) {
  const { content, marks, signers, me, status } = paper;
  const photoUrls = {
    small: (id: string) => `${paperLink.photo(token, id)}?small`,
    large: (id: string) => paperLink.photo(token, id),
  };
  // Once everyone has signed, this is the PDF that everybody keeps.
  if (marks && status === 'done') return <PdfPages url={paperLink.pdf(token)} />;
  return (
    <>
      {marks && (
        <PdfPages url={paperLink.sentPdf(token)} onOpen={onOpen}>
          {(index, page) => (
            <>
              <PdfInk index={index} page={page} marks={marks} signers={signers} />
              <MarkSpots index={index} marks={marks} signers={signers} me={me} />
            </>
          )}
        </PdfPages>
      )}
      {(!marks || content.blocks.length > 0) && (
        <PaperSheet paper={content} signers={signers} photoUrls={photoUrls} />
      )}
    </>
  );
}

function titleFor({ me, status, isMyTurn, walk }: PaperToSign): string {
  if (status === 'done') return t`Everyone has signed`;
  if (status === 'declined') return t`This won’t be signed`;
  if (status === 'expired') return t`This ran out of time`;
  if (me.signedAt !== null) return t`Thank you. You’ve signed`;
  if (!isMyTurn) return t`It isn’t your turn yet`;
  return walk !== null ? t`Please look at each room and sign` : t`Please read this and sign`;
}

function Standing({ paper, token }: { paper: PaperToSign; token: string }) {
  const { status, me, from, contact, expiresAt, isMyTurn } = paper;
  if (status === 'done') {
    return (
      <div className="sign-standing">
        <p>{t`Your copy went out by email, too. Please keep it.`}</p>
        <a className="button" href={paperLink.pdf(token)} target="_blank" rel="noreferrer">
          {t`Open the signed PDF`}
        </a>
      </div>
    );
  }
  if (status === 'declined') {
    return (
      <p className="sign-standing">{t`Somebody said no to it, so nobody needs to sign. Write to ${from} at ${contact} with any questions.`}</p>
    );
  }
  if (status === 'expired') {
    return <p className="sign-standing">{t`Ask ${from} at ${contact} to send it again.`}</p>;
  }
  if (me.signedAt !== null) {
    return (
      <p className="sign-standing">{t`Once everyone has signed, you get the finished paper by email.`}</p>
    );
  }
  if (!isMyTurn) {
    return <p className="sign-standing">{t`You sign after the tenants. We’ll send you an email then.`}</p>;
  }
  return (
    <p className="sign-standing">{t`Take your time. It works until ${longDate(dayOf(expiresAt, HOME_TIME_ZONE))}, and nothing happens until you tap “Sign” below the paper.`}</p>
  );
}

interface TurnProps {
  paper: PaperToSign;
  token: string;
  /** Saying no works even when the PDF doesn't open. */
  canSign: boolean;
  onDone: (paper: PaperToSign) => void;
}

function Turn({ paper, token, canSign, onDone }: TurnProps) {
  const { me, from, contact } = paper;
  const [isDeclining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const finish = (after: PaperToSign) => {
    onDone(after);
    window.scrollTo({ top: 0 });
  };
  const sign = useAction(async (signature: Parameters<typeof paperLink.sign>[1]) =>
    finish(await paperLink.sign(token, signature)),
  );
  const decline = useAction(async () => finish(await paperLink.decline(token, reason)));
  if (isDeclining) {
    return (
      <div className="sign-form">
        <Field label={t`What isn’t right?`} hint={t`${from} gets to read this. You can also leave it empty.`}>
          {(ids) => (
            <textarea
              {...ids}
              rows={4}
              maxLength={1000}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          )}
        </Field>
        <div className="form-actions">
          <button type="button" className="button" disabled={decline.isBusy} onClick={() => decline.run()}>
            {decline.isBusy ? t`One moment…` : t`Say no to it`}
          </button>
          <button type="button" className="text-button" onClick={() => setDeclining(false)}>
            {t`Never mind`}
          </button>
        </div>
        <Problem error={decline.error} />
      </div>
    );
  }
  const sayNo = (
    <button type="button" className="text-button" onClick={() => setDeclining(true)}>
      {t`I don’t want to sign this`}
    </button>
  );
  if (!canSign) return <p>{sayNo}</p>;
  return (
    <SignForm
      name={me.name}
      asker={{ from, contact }}
      booklet={paper.booklet}
      walk={paper.walk}
      asksAddress={paper.asksAddress}
      isBusy={sign.isBusy}
      error={sign.error}
      onSign={(signature) => sign.run(signature)}
    >
      {sayNo}
    </SignForm>
  );
}
