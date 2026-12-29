import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { placeWords } from '../../shared/buildings.ts';
import { daysAfter } from '../../shared/dates.ts';
import { dayName, dayOf, localDate } from '../../shared/format.ts';
import { bookletPath } from '../../shared/lead.ts';
import {
  hasEveryone,
  isTurnOf,
  REMIND_AFTER_DAYS,
  type Signer,
  type SigningDetail,
} from '../../shared/signing.ts';
import { known, t } from '../../shared/translate.ts';
import { useRole } from '../account.tsx';
import { op, type Signature } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { houseOf, useHomes } from '../properties.ts';
import { tx } from '../rich.tsx';
import { isExpired, signingWords } from '../signing.ts';
import { Confirm } from '../ui/Confirm.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { fileUrl } from '../ui/FileThumb.tsx';
import { MarkSpots } from '../ui/MarkSpots.tsx';
import { PaperSheet } from '../ui/PaperSheet.tsx';
import { PdfInk } from '../ui/PdfInk.tsx';
import { PdfPages } from '../ui/PdfPages.tsx';
import { Section } from '../ui/Section.tsx';
import type { DemoLink } from '../ui/SendToSign.tsx';
import { Page } from '../ui/Shell.tsx';
import { SignForm } from '../ui/SignForm.tsx';
import { Failed } from './Failed.tsx';
import './signing-page.css';

/** One paper that went out: who has signed, and the owner's own turn at the end. */
export function SigningPage() {
  const { signingId = '' } = useParams();
  const { data: signing, error, reload } = useRead('get_signing', { signingId });
  const { homes } = useHomes();
  if (error && !signing) return <Failed error={error} onRetry={reload} />;
  const home = homes?.find(({ id }) => id === signing?.propertyId);
  return (
    <Page
      title={signing ? known(signing.title) : t`A paper to sign`}
      {...(signing && { subtitle: placeWords(signing.place) })}
      {...(home && { house: houseOf(home) })}
      back={
        signing?.leaseId
          ? { to: `/leases/${signing.leaseId}`, label: t`Lease` }
          : { to: '/papers', label: t`Papers` }
      }
    >
      {signing && <Follow signing={signing} />}
    </Page>
  );
}

const linksIn = (state: unknown): DemoLink[] => {
  const links = (state as { links?: DemoLink[] } | null)?.links;
  return Array.isArray(links) ? links : [];
};

function Follow({ signing }: { signing: SigningDetail }) {
  const { canWrite } = useRole(signing.clusterId);
  const { state } = useLocation();
  const [links, setLinks] = useState<DemoLink[]>(() => linksIn(state));
  const { signers, status, fileId } = signing;
  const [canRead, setCanRead] = useState(false);
  const isOut = status === 'out' && !isExpired(signing, new Date());
  const mine = signers.find(
    (signer) => signer.role === 'Landlord' && signer.email === null && isTurnOf(signer, signers),
  );
  return (
    <div className="signing-desk">
      <div>
        <p className="signing-stands">{signingWords(signing, new Date())}.</p>
        {isOut && mine && (
          <p className="signing-last">
            {signing.paper === 'renewal'
              ? t`Every tenant has signed. Once you do, it’s final: everyone gets the PDF, and the new term is in your records.`
              : t`Every tenant has signed. Once you do, it’s final, and everyone gets the PDF.`}
          </p>
        )}
        {fileId && (
          <>
            <p className="after">
              <a className="button" href={fileUrl(fileId)} target="_blank" rel="noreferrer">
                {t`Open the signed PDF`}
              </a>
            </p>
            <p className="after">
              {tx`It’s saved in ${<Link to={`/properties/${signing.propertyId}#files`}>{t`Photos and papers`}</Link>} at ${placeWords(signing.place)}.`}
            </p>
          </>
        )}
        {signing.booklet !== null && status !== 'taken_back' && (
          <p className="after">
            {t`EPA’s booklet about lead went along.`}{' '}
            <a href={bookletPath(signing.booklet)} target="_blank" rel="noreferrer">{t`See the booklet`}</a>
          </p>
        )}
        <Section title={t`Who signs`}>
          <ul className="rows">
            {signers.map((signer) => (
              <SignerRow
                key={signer.id}
                signer={signer}
                signing={signing}
                isOut={isOut}
                canWrite={canWrite}
                demoLink={links.find(({ name }) => name === signer.name)?.link}
                onLinks={setLinks}
              />
            ))}
          </ul>
        </Section>
      </div>
      <div className="signing-paper">
        <ToRead signing={signing} onOpen={() => setCanRead(true)} />
      </div>
      <div className="signing-act">
        {canWrite && isOut && mine && (canRead || !signing.own) && (
          <MyTurn key={mine.id} signing={signing} signer={mine} />
        )}
        {canWrite && (status === 'declined' || (status === 'out' && !hasEveryone(signers))) && (
          <TakeBack signing={signing} />
        )}
      </div>
    </div>
  );
}

/** The owner's own PDF with who signed where, and once everyone has, the PDF that everybody keeps. */
function ToRead({ signing, onOpen }: { signing: SigningDetail; onOpen: () => void }) {
  const { id, paper, own, content, signers, fileId } = signing;
  const large = (photoId: string) => `/api/signings/${id}/photos/${photoId}`;
  const photoUrls = { large, small: (photoId: string) => `${large(photoId)}?small` };
  if (paper === 'own' && fileId) return <PdfPages url={fileUrl(fileId)} />;
  return (
    <>
      {own && (
        <PdfPages url={fileUrl(own.fileId)} onOpen={onOpen}>
          {(index, page) => (
            <>
              <PdfInk index={index} page={page} marks={own.marks} signers={signers} />
              <MarkSpots index={index} marks={own.marks} signers={signers} />
            </>
          )}
        </PdfPages>
      )}
      {(paper !== 'own' || content.blocks.length > 0) && (
        <PaperSheet paper={content} signers={signers} photoUrls={photoUrls} />
      )}
    </>
  );
}

interface SignerRowProps {
  signer: Signer;
  signing: SigningDetail;
  /** Whether somebody can still sign it. */
  isOut: boolean;
  canWrite: boolean;
  /** In a demo no email goes out, so the page has the tenant's link. */
  demoLink: string | undefined;
  onLinks: (links: DemoLink[]) => void;
}

function SignerRow({ signer, signing, isOut, canWrite, demoLink, onLinks }: SignerRowProps) {
  const {
    id: signerId,
    name,
    role,
    email,
    signedAt,
    typedName,
    declinedAt,
    reason,
    isCopyDue,
    newAddress,
  } = signer;
  const hasOtherName =
    role === 'Tenant' && typedName !== null && typedName.toLowerCase() !== name.toLowerCase();
  const today = localDate(new Date());
  const stands =
    signedAt !== null
      ? t`Signed ${dayName(dayOf(signedAt), today)}`
      : declinedAt !== null
        ? t`Said no ${dayName(dayOf(declinedAt), today)}`
        : isTurnOf(signer, signing.signers)
          ? t`Hasn’t signed yet`
          : t`Signs last`;
  return (
    <li className="row">
      <span className="grow">
        <span className="name">{name}</span>
        <span className="soft">{role === 'Landlord' && email === null ? t`Signs here in ypuf` : email}</span>
        {hasOtherName && <span className="soft">{t`Typed the name “${typedName}”`}</span>}
        {newAddress && <span className="soft">{t`New address: ${newAddress}`}</span>}
        {isCopyDue && (
          <span className="soft">{t`The PDF hasn’t reached them by email yet. Texas gives you 3 business days, so send it yourself if this stays.`}</span>
        )}
        {reason && <span className="soft">{t`“${reason}”`}</span>}
        {demoLink && signedAt === null && (
          <span className="soft">
            {t`The demo doesn’t send emails.`}{' '}
            <a href={demoLink} target="_blank" rel="noreferrer">{t`Open the link as ${name}`}</a>
          </span>
        )}
        {isOut && <Reminder signer={signer} signing={signing} />}
        {isOut && canWrite && email !== null && isTurnOf(signer, signing.signers) && (
          <SendAgain
            key={email}
            signingId={signing.id}
            signerId={signerId}
            name={name}
            email={email}
            onLinks={onLinks}
          />
        )}
      </span>
      <span className="soft">{stands}</span>
    </li>
  );
}

/** When ypuf reminded them, or when it will. */
function Reminder({ signer, signing: { clusterId, expiresAt } }: { signer: Signer; signing: SigningDetail }) {
  const { signedAt, askedAt, remindedAt } = signer;
  const { data: rules } = useRead('get_house_rules', { clusterId });
  const today = localDate(new Date());
  if (signedAt !== null || askedAt === null) return null;
  if (remindedAt !== null) {
    return <span className="soft">{t`ypuf reminded them ${dayName(dayOf(remindedAt), today)}`}</span>;
  }
  const day = daysAfter(dayOf(askedAt), REMIND_AFTER_DAYS);
  if (!rules?.remindsSigners || day < today || day > dayOf(expiresAt)) return null;
  return <span className="soft">{t`ypuf reminds them ${dayName(day, today)}`}</span>;
}

interface SendAgainProps {
  signingId: string;
  signerId: string;
  name: string;
  email: string;
  onLinks: (links: DemoLink[]) => void;
}

/** A new link, to the same address or the right one. */
function SendAgain({ signingId, signerId, name, email, onLinks }: SendAgainProps) {
  const [to, setTo] = useState<string | null>(null);
  const again = useAction(async () => {
    const { links } = await op<{ links?: DemoLink[] }>('send_signing_again', {
      signingId,
      signerId,
      email: to,
    });
    if (links) onLinks(links);
    setTo(null);
  });
  if (to === null) {
    return (
      <button type="button" className="text-button" onClick={() => setTo(email)}>
        {t`Send it again`}
      </button>
    );
  }
  return (
    <form
      className="send-again"
      onSubmit={(event) => {
        event.preventDefault();
        void again.run();
      }}
    >
      <Field label={t`Email of ${name}`} hint={t`The link they have now stops working.`}>
        {(ids) => (
          <input {...ids} type="email" required value={to} onChange={(event) => setTo(event.target.value)} />
        )}
      </Field>
      <div className="form-actions">
        <button type="submit" className="button" disabled={again.isBusy}>
          {again.isBusy ? t`Sending…` : t`Send it`}
        </button>
        <button type="button" className="text-button" onClick={() => setTo(null)}>
          {t`Never mind`}
        </button>
      </div>
      <Problem error={again.error} />
    </form>
  );
}

function MyTurn({ signing, signer }: { signing: SigningDetail; signer: Signer }) {
  const sign = useAction((signature: Signature) =>
    op('sign_paper', { signingId: signing.id, signerId: signer.id, ...signature }),
  );
  return (
    <SignForm
      name={signer.name}
      asker={null}
      isBusy={sign.isBusy}
      error={sign.error}
      onSign={(signature) => sign.run(signature)}
    />
  );
}

function TakeBack({ signing }: { signing: SigningDetail }) {
  const isOver = signing.status === 'declined';
  return (
    <div className="after-list">
      <Confirm
        label={isOver ? t`Put it away` : t`Take it back`}
        question={isOver ? t`Put this paper away?` : t`Take this paper back?`}
        yes={isOver ? t`Put it away` : t`Take it back`}
        isQuiet={isOver}
        onYes={() => op('take_back_signing', { signingId: signing.id })}
      >
        {isOver
          ? t`It leaves your home screen. You can write a new one and send that.`
          : t`The links stop working, and what somebody signed already doesn’t count. To change something, take it back and send a new one.`}
      </Confirm>
    </div>
  );
}
