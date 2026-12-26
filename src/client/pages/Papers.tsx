import { Link, useSearchParams } from 'react-router';
import { longDate } from '../../shared/dates.ts';
import { PAPER_TERMS_VERSION, PAPERS, PAPERS_CHECKED_ON } from '../../shared/papers/index.ts';
import { PAPER_IDS, type PaperForm, type PaperId } from '../../shared/papers/paper.ts';
import { t } from '../../shared/translate.ts';
import { useAccount } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { tx } from '../rich.tsx';
import { useSite } from '../site.tsx';
import { Problem } from '../ui/Field.tsx';
import { OutToSign } from '../ui/OutToSign.tsx';
import { OwnPapers } from '../ui/OwnPapers.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { Failed } from './Failed.tsx';
import './papers.css';

const WHEN: Record<PaperForm['when'], string> = {
  before: t`Before they move in`,
  moving_in: t`Moving in`,
  staying: t`When they stay`,
  trouble: t`When it goes wrong`,
};

export function PapersPage() {
  const { data: shelf, error, reload } = useRead('list_papers');
  if (error && !shelf) return <Failed error={error} onRetry={reload} />;
  return (
    <Page title={t`Papers`}>
      {shelf && (shelf.agreedOn === null ? <BeforeTheFirst /> : <Shelf agreedOn={shelf.agreedOn} />)}
    </Page>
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

function Shelf({ agreedOn }: { agreedOn: string }) {
  const [params] = useSearchParams();
  const about = params.size > 0 ? `?${params}` : '';
  const leaseId = params.get('lease');
  const { clusters } = useAccount();
  const byWhen = Map.groupBy(PAPER_IDS, (id) => PAPERS[id].when);
  return (
    <>
      <p className="papers-reminder">
        {tx`Templates for Texas, and not a substitute for the advice of an attorney. You read what that means on ${longDate(agreedOn)}.`}
      </p>
      <div className="papers-out">
        {clusters.map(({ id }) => (
          <OutToSign key={id} clusterId={id} />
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
      <div className="papers-shelf">
        {[...byWhen].map(([when, ids]) => (
          <Section key={when} title={WHEN[when]}>
            <ul className="rows">
              {ids.map((id) => (
                <PaperRow key={id} id={id} about={about} />
              ))}
              {when === 'trouble' && leaseId && (
                <li className="row">
                  <span className="grow">
                    <Link to={`/leases/${leaseId}/proof`} className="name">
                      {t`The proof folder`}
                    </Link>
                    <span className="soft">{t`The lease, the rent, the notice, and the photos in one PDF for the judge`}</span>
                  </span>
                </li>
              )}
            </ul>
          </Section>
        ))}
      </div>
    </>
  );
}

function PaperRow({ id, about }: { id: PaperId; about: string }) {
  return (
    <li className="row">
      <span className="grow">
        <Link to={`/papers/${id}${about}`} className="name">
          {PAPERS[id].title}
        </Link>
        <span className="soft">{PAPERS[id].about}</span>
      </span>
    </li>
  );
}
