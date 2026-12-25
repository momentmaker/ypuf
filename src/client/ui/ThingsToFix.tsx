import type { ReactNode } from 'react';
import { longDate } from '../../shared/dates.ts';
import { type Equipment, equipmentName, isUnderWarranty, type RepairDetail } from '../../shared/equipment.ts';
import { vendorNote } from '../../shared/letters.ts';
import type { Property } from '../../shared/records.ts';
import { known, t } from '../../shared/translate.ts';
import { useAccount } from '../account.tsx';
import { useRead } from '../data.ts';
import { ageWords, labelWords, warrantyWords } from '../equipment.ts';
import { textLink } from '../links.ts';
import { tx } from '../rich.tsx';
import { CopyText } from './CopyText.tsx';
import { LitWindow } from './Icon.tsx';
import { Section } from './Section.tsx';

interface ThingsToFixProps {
  repair: RepairDetail;
  property: Property;
  today: string;
}

/** What the house book knows about whatever broke, before anyone is paid. */
export function ThingsToFix({ repair, property, today }: ThingsToFixProps) {
  const { user } = useAccount();
  const { data: vendors } = useRead('list_vendors', { clusterId: repair.clusterId });
  const vendor = vendors?.find(({ id }) => id === repair.vendorId);
  if (repair.things.length === 0) return null;
  const isDone = repair.status === 'done';
  return (
    <Section title={t`From the house book`}>
      <ul className="rows">
        {repair.things.map((one) => {
          const note = vendorNote({
            vendor: repair.vendor,
            sender: user.name || user.email,
            property,
            repair,
            thing: one,
          });
          return (
            <li key={one.id} className="row">
              {!isDone && isUnderWarranty(one, today) && <LitWindow />}
              <span className="grow">
                <span className="name">{known(equipmentName(one))}</span>
                {!isDone && isUnderWarranty(one, today) && <Covered one={one} />}
                <Lines
                  lines={[
                    labelWords(one),
                    ageWords(one, today),
                    isDone || !isUnderWarranty(one, today) ? warrantyWords(one, today) : null,
                    one.notes,
                  ]}
                />
                {!isDone && (
                  <span className="book-actions">
                    {vendor?.phone && (
                      <a className="text-button" href={textLink(vendor.phone, note)}>
                        {tx`Text ${vendor.name}`}
                      </a>
                    )}
                    <CopyText text={note} label={t`Copy a note for whoever comes`} />
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function Covered({ one }: { one: Equipment }) {
  const until = (
    <strong key="until">{t`Still under warranty until ${longDate(one.warrantyUntil ?? '')}.`}</strong>
  );
  return (
    <span>
      {one.brand === null
        ? tx`${until} Call the maker before you pay anyone.`
        : tx`${until} Call ${one.brand} before you pay anyone.`}
    </span>
  );
}

const Lines = ({ lines }: { lines: (string | null)[] }): ReactNode =>
  lines.map(
    (line) =>
      line && (
        <span key={line} className="soft">
          {line}
        </span>
      ),
  );
