import { localDate } from '../../shared/format.ts';
import type { Cluster } from '../../shared/records.ts';
import { yearToWorkOn } from '../../shared/tax-time.ts';
import { t } from '../../shared/translate.ts';
import { useRole } from '../account.tsx';
import { moneySentence } from '../answers.ts';
import { useRead } from '../data.ts';
import { doorsOf } from '../doors.ts';
import { litPages } from '../lit-pages.ts';
import { bankNote, billsNote, keptNote, rentNote, spentNote, taxesNote } from '../notes.ts';
import { useHomes } from '../properties.ts';
import { DoorRow } from '../street/DoorRow.tsx';
import { ClusterSelect, useChosenCluster } from '../ui/ClusterSelect.tsx';
import { NotLoaded } from '../ui/NotLoaded.tsx';
import type { DrawnPage } from '../ui/places.ts';
import { PageOnShelf, Shelf } from '../ui/Shelf.tsx';
import '../ui/shelf.css';
import { Page } from '../ui/Shell.tsx';

export function MoneyPage() {
  const cluster = useChosenCluster();
  if (cluster) return <Money key={cluster.id} cluster={cluster} />;
  return (
    <Page title={t`Money`}>
      <p>{t`Nothing is shared with you yet.`}</p>
    </Page>
  );
}

function Money({ cluster }: { cluster: Cluster }) {
  const { id: clusterId } = cluster;
  const today = localDate(new Date());
  const year = Number(today.slice(0, 4));
  const { canWrite } = useRole(clusterId);
  const reads = {
    leases: useRead('list_leases', { clusterId, today, includePast: true }),
    bills: useRead('list_bills', { clusterId }),
    spending: useRead('summarize_expenses', { clusterId, year }),
    earnings: useRead('get_earnings', { clusterId, year, today }),
    taxes: useRead('list_tax_cases', { clusterId, today }),
    bank: useRead('list_bank_lines', canWrite ? { clusterId, today } : null),
  };
  const [leases, bills, spending] = [reads.leases.data, reads.bills.data, reads.spending.data];
  const [earnings, taxes, bank] = [reads.earnings.data, reads.taxes.data, reads.bank.data];
  const { homes, mailbox } = useHomes();
  const lit = litPages(
    homes?.filter((home) => home.clusterId === clusterId),
    mailbox && { ...mailbox, bills: mailbox.bills.filter(({ id }) => bills?.some((bill) => bill.id === id)) },
  );
  const standing = (page: DrawnPage, note = '') => (
    <PageOnShelf page={page} clusterId={clusterId} note={note} isLit={lit.has(page)} glides />
  );
  const doors = leases ? doorsOf(leases, today) : [];
  const inCluster = `?${new URLSearchParams({ cluster: clusterId })}`;
  return (
    <Page
      title={t`Money`}
      heading={leases && moneySentence(leases, today)}
      stage={
        doors.length > 0 && <DoorRow doors={doors} more={`/rent${inCluster}`} from={`/money${inCluster}`} />
      }
    >
      <ClusterSelect value={clusterId} />
      <NotLoaded reads={Object.values(reads)} />
      <div className="shelves">
        <section>
          <h2>{t`In`}</h2>
          <Shelf>
            {standing('/rent', leases && rentNote(leases, today, lit.has('/rent')))}
            {canWrite && (
              <PageOnShelf
                page="/rent/bank"
                clusterId={clusterId}
                note={bank ? bankNote(bank.open) : ''}
                isLit={bank !== undefined && bank.open > 0}
                glides
              />
            )}
          </Shelf>
        </section>
        <section>
          <h2>{t`Out`}</h2>
          <Shelf>
            {standing('/bills', bills && billsNote(bills, today))}
            {standing('/expenses', spending && spentNote(spending))}
            {standing('/taxes', taxes && taxesNote(taxes.properties))}
            {standing('/spending')}
          </Shelf>
        </section>
        <section>
          <h2>{t`What’s left`}</h2>
          <Shelf>
            {standing('/earnings', earnings && keptNote(earnings))}
            {standing('/tax-time', String(yearToWorkOn(today)))}
          </Shelf>
        </section>
      </div>
    </Page>
  );
}
