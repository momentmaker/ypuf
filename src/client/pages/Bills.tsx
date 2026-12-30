import { useState } from 'react';
import type { BillComparison } from '../../shared/bill-changes.ts';
import { localDate, wholeAmount } from '../../shared/format.ts';
import { fromCents, toCents } from '../../shared/money.ts';
import type { Cluster } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { useRole } from '../account.tsx';
import { roundly } from '../answers.ts';
import { monthlyTotal } from '../bills.ts';
import { useRead } from '../data.ts';
import { billsHeading } from '../headings.ts';
import { onlyId, useHomes, usePropertyNames } from '../properties.ts';
import { BillForm } from '../ui/BillForm.tsx';
import { BillRows } from '../ui/Bills.tsx';
import { ClusterSelect, useChosenCluster } from '../ui/ClusterSelect.tsx';
import { Fold, Folds } from '../ui/Fold.tsx';
import { NotLoaded } from '../ui/NotLoaded.tsx';
import { Page } from '../ui/Shell.tsx';
import { isAllCheaper, NextTwelveMonths, WhatWentUp } from '../ui/WhatWentUp.tsx';

export function BillsPage() {
  const cluster = useChosenCluster();
  if (!cluster) {
    return (
      <Page title={t`Bills`}>
        <p>{t`Nothing is shared with you yet.`}</p>
      </Page>
    );
  }
  return <EveryBill key={cluster.id} cluster={cluster} />;
}

function EveryBill({ cluster: { id: clusterId } }: { cluster: Cluster }) {
  const today = localDate(new Date());
  const { canWrite } = useRole(clusterId);
  const read = useRead('list_bills', { clusterId });
  const { data: bills } = read;
  const { data: compared } = useRead('compare_bills', { clusterId });
  const { homes: all, mailbox } = useHomes();
  const homes = all?.filter((home) => home.clusterId === clusterId);
  const properties = usePropertyNames(clusterId);
  const [isAdding, setAdding] = useState(false);
  const total = monthlyTotal(bills?.filter(({ expenseId }) => expenseId === null) ?? []);
  const needs = [...(homes?.flatMap((one) => one.needs) ?? []), ...(mailbox?.bills ?? [])];
  const now = needs.filter(({ waitsUntil }) => waitsUntil === null);
  return (
    <Page
      title={t`Bills`}
      heading={bills && billsHeading(bills, today)}
      subtitle={total ? t`About ${wholeAmount(total)} in a usual month` : undefined}
    >
      <ClusterSelect value={clusterId} />
      <NotLoaded reads={[read]} />
      {bills && homes && (
        <BillRows
          bills={bills}
          today={today}
          canWrite={canWrite}
          dueSoon={now.map(({ id }) => id)}
          homes={homes}
          isQuiet
        />
      )}
      {isAdding && properties && (
        <BillForm
          clusterId={clusterId}
          propertyId={onlyId(properties)}
          properties={properties}
          onClose={() => setAdding(false)}
        />
      )}
      {canWrite && !isAdding && (
        <p className="after">
          <button
            type="button"
            className="button quiet"
            onClick={() => setAdding(true)}
          >{t`Add a bill`}</button>
        </p>
      )}
      {properties && compared && (
        <Compared compared={compared} clusterId={clusterId} properties={properties} />
      )}
    </Page>
  );
}

interface ComparedProps {
  compared: BillComparison;
  clusterId: string;
  properties: { id: string; name: string }[];
}

function Compared({ compared: { changes, ahead }, clusterId, properties }: ComparedProps) {
  const more = fromCents(changes.reduce((cents, { perYear }) => cents + toCents(perYear), 0));
  const isCheaper = isAllCheaper(changes);
  return (
    <div className="after-section">
      <Folds>
        {changes.length > 0 && (
          <Fold
            title={isCheaper ? t`What got cheaper` : t`What went up`}
            answer={toCents(more) < 0 ? t`${roundly(more)} less a year` : t`${roundly(more)} more a year`}
          >
            <WhatWentUp clusterId={clusterId} properties={properties} />
          </Fold>
        )}
        {ahead.properties.length > 0 && (
          <Fold title={t`The next 12 months`} answer={t`About ${roundly(ahead.total)}`}>
            <NextTwelveMonths clusterId={clusterId} properties={properties} />
          </Fold>
        )}
      </Folds>
    </div>
  );
}
