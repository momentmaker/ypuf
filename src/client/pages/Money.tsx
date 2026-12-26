import { localDate } from '../../shared/format.ts';
import type { Cluster } from '../../shared/records.ts';
import { plural, t } from '../../shared/translate.ts';
import { billsAnswer, makesAnswer, moneySentence, rentAnswer, spentAnswer, taxesAnswer } from '../answers.ts';
import { useRead } from '../data.ts';
import { ClusterSelect, useChosenCluster } from '../ui/ClusterSelect.tsx';
import { Lead, Leads } from '../ui/Leads.tsx';
import { Page } from '../ui/Shell.tsx';
import '../ui/fold.css';

export function MoneyPage() {
  const cluster = useChosenCluster();
  return (
    <Page title={t`Money`}>
      {cluster ? <Money key={cluster.id} cluster={cluster} /> : <p>{t`Nothing is shared with you yet.`}</p>}
    </Page>
  );
}

function Money({ cluster }: { cluster: Cluster }) {
  const { id: clusterId } = cluster;
  const today = localDate(new Date());
  const year = Number(today.slice(0, 4));
  const { data: leases } = useRead('list_leases', { clusterId, today });
  const { data: bills } = useRead('list_bills', { clusterId });
  const { data: spending } = useRead('summarize_expenses', { clusterId, year });
  const { data: earnings } = useRead('get_earnings', { clusterId, year, today });
  const { data: taxes } = useRead('list_tax_cases', { clusterId, today });
  const { data: bank } = useRead('list_bank_lines', { clusterId, today });
  const inCluster = `?${new URLSearchParams({ cluster: clusterId })}`;
  return (
    <>
      <ClusterSelect value={clusterId} />
      {leases && <p className="sentence">{moneySentence(leases, today)}</p>}
      <Leads>
        <Lead to={`/rent${inCluster}`} title={t`Rent`} answer={leases ? rentAnswer(leases, today) : null} />
        <Lead to={`/bills${inCluster}`} title={t`Bills`} answer={bills ? billsAnswer(bills, today) : null} />
        <Lead
          to={`/expenses${inCluster}`}
          title={t`Expenses`}
          answer={spending ? spentAnswer(spending, year) : null}
        />
        <Lead
          to={`/earnings${inCluster}`}
          title={t`What each one makes`}
          answer={earnings ? makesAnswer(earnings) : null}
        />
        <Lead
          to={`/spending${inCluster}`}
          title={t`Spent on each`}
          answer={t`Side by side, like Schedule E`}
        />
        <Lead
          to={`/taxes${inCluster}`}
          title={t`Property tax`}
          answer={taxes ? taxesAnswer(taxes.properties) : null}
        />
        <Lead to={`/tax-time${inCluster}`} title={t`Tax time`} answer={t`Your year, for your tax preparer`} />
        <Lead
          to={`/rent/bank${inCluster}`}
          title={t`From your bank`}
          answer={
            bank
              ? bank.open === 0
                ? t`Nothing to look at`
                : t`${plural(bank.open, 'line')} to look at`
              : null
          }
        />
      </Leads>
    </>
  );
}
