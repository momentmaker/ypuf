import { useState } from 'react';
import { localDate, wholeAmount } from '../../shared/format.ts';
import type { Cluster } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { useRole } from '../account.tsx';
import { monthlyTotal } from '../bills.ts';
import { useRead } from '../data.ts';
import { onlyId, usePropertyNames } from '../properties.ts';
import { BillForm } from '../ui/BillForm.tsx';
import { BillRows } from '../ui/Bills.tsx';
import { ClusterSelect, useChosenCluster } from '../ui/ClusterSelect.tsx';
import { Problem } from '../ui/Field.tsx';
import { Page } from '../ui/Shell.tsx';
import { NextTwelveMonths, WhatWentUp } from '../ui/WhatWentUp.tsx';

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
  const { data: bills, error } = useRead('list_bills', { clusterId });
  const { data: home } = useRead('get_home', { today });
  const properties = usePropertyNames(clusterId);
  const [isAdding, setAdding] = useState(false);
  const total = monthlyTotal(bills?.filter(({ expenseId }) => expenseId === null) ?? []);
  const needs = [...(home?.homes.flatMap((one) => one.needs) ?? []), ...(home?.mailbox.bills ?? [])];
  return (
    <Page title={t`Bills`} subtitle={total ? t`About ${wholeAmount(total)} in a usual month` : undefined}>
      <div className="toolbar">
        <ClusterSelect value={clusterId} />
        {canWrite && !isAdding && (
          <button
            type="button"
            className="button quiet"
            onClick={() => setAdding(true)}
          >{t`Add a bill`}</button>
        )}
      </div>
      <Problem error={error} />
      {isAdding && properties && (
        <BillForm
          clusterId={clusterId}
          propertyId={onlyId(properties)}
          properties={properties}
          onClose={() => setAdding(false)}
        />
      )}
      {bills && properties && (
        <BillRows
          bills={bills}
          today={today}
          canWrite={canWrite}
          dueSoon={needs.map(({ id }) => id)}
          properties={properties}
          isQuiet={isAdding}
        />
      )}
      {properties && (
        <>
          <WhatWentUp clusterId={clusterId} properties={properties} />
          <NextTwelveMonths clusterId={clusterId} properties={properties} />
        </>
      )}
    </Page>
  );
}
