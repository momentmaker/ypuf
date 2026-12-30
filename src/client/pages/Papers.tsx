import { Link, useSearchParams } from 'react-router';
import { placeWords } from '../../shared/buildings.ts';
import { longDate } from '../../shared/dates.ts';
import { PAPER_TERMS_VERSION, PAPERS, PAPERS_CHECKED_ON } from '../../shared/papers/index.ts';
import { PAPER_IDS, type PaperForm, type PaperId } from '../../shared/papers/paper.ts';
import type { Signing } from '../../shared/signing.ts';
import { known, t } from '../../shared/translate.ts';
import { useAccount } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead, useReadEach } from '../data.ts';
import { papersHeading } from '../headings.ts';
import { tx } from '../rich.tsx';
import { isMyTurn, papersOnTop, signingWords } from '../signing.ts';
import { useSite } from '../site.tsx';
import { Problem } from '../ui/Field.tsx';
import { NotLoaded } from '../ui/NotLoaded.tsx';
import { OwnPapers } from '../ui/OwnPapers.tsx';
import { PaperThumb } from '../ui/PaperThumb.tsx';
import { Shelf, Standing } from '../ui/Shelf.tsx';
import '../ui/shelf.css';
import { Page } from '../ui/Shell.tsx';
import type { ThingName } from '../ui/thing-names.ts';
import { Failed } from './Failed.tsx';
import './papers.css';

const WHEN: Record<PaperForm['when'], string> = {
  before: t`Before they move in`,
  moving_in: t`Moving in`,
  staying: t`When they stay`,
  trouble: t`When it goes wrong`,
};

const PICTURES: Record<PaperId, ThingName> = {
  application: 'checklist',
  rental_history: 'phone',
  lease: 'door',
  pets: 'paw',
  guaranty: 'person',
  condition: 'photo',
  renewal: 'week',
  pay_or_vacate: 'clock',
  vacate: 'boxes',
};

export function PapersPage() {
  const { data: shelf, error, reload } = useRead('list_papers');
  const { clusters } = useAccount();
  const reads = useReadEach(
    'list_signings',
    clusters.map(({ id }) => ({ clusterId: id })),
  );
  if (error && !shelf) return <Failed error={error} onRetry={reload} />;
  const signings = reads.flatMap(({ data }) => data ?? []);
  const areLoaded = reads.every(({ data }) => data !== undefined);
  const now = new Date();
  return (
    <Page
      title={t`Papers`}
      heading={areLoaded && signings.length > 0 ? papersHeading(signings, now) : undefined}
    >
      <NotLoaded reads={reads} />
      {shelf && (
        <>
          <OnTop signings={papersOnTop(signings, now)} now={now} />
          {shelf.agreedOn === null ? <BeforeTheFirst /> : <Templates agreedOn={shelf.agreedOn} />}
        </>
      )}
    </Page>
  );
}

/** The papers that went out, as they lie on the desk. */
function OnTop({ signings, now }: { signings: Signing[]; now: Date }) {
  if (signings.length === 0) return null;
  return (
    <ul className="papers-on-top">
      {signings.map((signing) => {
        const mine = isMyTurn(signing) ? signing.signers.filter(({ email }) => email === null) : [];
        return (
          <li key={signing.id}>
            <Link to={`/signings/${signing.id}`}>
              <PaperThumb signers={signing.signers} mine={mine.map(({ id }) => id)} />
              <span className="name">{known(signing.title)}</span>
              <span className="soft">{placeWords(signing.place)}</span>
              <span className="soft">{signingWords(signing, now)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** What they are and aren't. Everyone reads it once, before the first paper. */
export function BeforeTheFirst() {
  const runBy = useSite()?.runBy;
  const agree = useAction(() => op('agree_to_papers', { version: PAPER_TERMS_VERSION }));
  return (
    <div className="papers-terms">
      <p className="lead">{t`A lease, a pet agreement, a late rent notice: ypuf fills them in with what it knows. Before the first one, please read this.`}</p>
      <ul className="papers-points">
        <li>{t`These are templates. They show what such a paper usually says in Texas. They aren’t legal advice, and they are not a substitute for the advice of an attorney.`}</li>
        <li>{t`Have a lawyer read them before you use them. Better still, use your own, once a lawyer has gone over it.`}</li>
        <li>{t`You can also use them the way they are. That’s up to you, and so is what you fill in and who you give it to.`}</li>
        <li>
          {runBy
            ? t`As far as the law allows, ${runBy} isn’t responsible for what happens because of them, even if one is wrong, incomplete, or out of date.`
            : t`As far as the law allows, whoever runs this ypuf isn’t responsible for what happens because of them, even if one is wrong, incomplete, or out of date.`}
        </li>
        <li>{t`Laws change. We last read the ones behind these papers on ${longDate(PAPERS_CHECKED_ON)}.`}</li>
      </ul>
      <button type="button" className="button" disabled={agree.isBusy} onClick={() => agree.run()}>
        {agree.isBusy ? t`One moment…` : t`I understand`}
      </button>
      <Problem error={agree.error} />
    </div>
  );
}

function Templates({ agreedOn }: { agreedOn: string }) {
  const [params] = useSearchParams();
  const about = params.size > 0 ? `?${params}` : '';
  const leaseId = params.get('lease');
  const { clusters } = useAccount();
  const byWhen = Map.groupBy(PAPER_IDS, (id) => PAPERS[id].when);
  return (
    <>
      <h2>{t`Start one`}</h2>
      <p className="papers-reminder">
        {tx`Templates for Texas, and not a substitute for the advice of an attorney. You read what that means on ${longDate(agreedOn)}.`}
      </p>
      <div className="shelves papers-shelves">
        {[...byWhen].map(([when, ids]) => (
          <section key={when}>
            <h3>{WHEN[when]}</h3>
            <Shelf>
              {ids.map((id) => (
                <li key={id}>
                  <Link to={`/papers/${id}${about}`} className="on-shelf" title={PAPERS[id].about}>
                    <Standing thing={PICTURES[id]} label={PAPERS[id].title} />
                  </Link>
                </li>
              ))}
              {when === 'trouble' && leaseId && (
                <li>
                  <Link to={`/leases/${leaseId}/proof`} className="on-shelf">
                    <Standing thing="courthouse" label={t`The proof folder`} />
                  </Link>
                </li>
              )}
            </Shelf>
          </section>
        ))}
      </div>
      {clusters.map((cluster) => (
        <OwnPapers
          key={cluster.id}
          cluster={cluster}
          about={params.get('cluster') === cluster.id ? about : ''}
          hasOthers={clusters.length > 1}
        />
      ))}
    </>
  );
}
