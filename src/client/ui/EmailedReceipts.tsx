import { dayName, dayOf, localDate } from '../../shared/format.ts';
import { t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { tx } from '../rich.tsx';
import { Confirm } from './Confirm.tsx';
import { CopyText } from './CopyText.tsx';
import { Problem } from './Field.tsx';
import { Section } from './Section.tsx';

/** Shows nothing where email can't come in. */
export function EmailedReceipts({ clusterId, title }: { clusterId: string; title: string }) {
  const { data: inbox } = useRead('get_inbox', { clusterId });
  const make = useAction(() => op('replace_inbox', { clusterId }));
  if (!inbox?.isAvailable) return null;
  const { address, lastEmailAt } = inbox;
  if (address === null) {
    return (
      <Section title={title}>
        <p>{t`Get your own address, and forward receipts to it. The PDFs and photos in them wait in your mailbox.`}</p>
        <p className="after">
          <button type="button" className="button quiet" disabled={make.isBusy} onClick={() => make.run()}>
            {make.isBusy ? t`One moment…` : t`Get an address`}
          </button>
        </p>
        <Problem error={make.error} />
      </Section>
    );
  }
  return (
    <Section title={title}>
      <p>{t`Forward a receipt here. Its PDFs and photos wait in your mailbox. Save the address as a contact, and keep it to yourself: whoever has it can send you files.`}</p>
      <p className="address">
        <code>{address}</code>
        <CopyText text={address} />
      </p>
      {lastEmailAt && (
        <p className="soft">{tx`Last email: ${dayName(dayOf(lastEmailAt), localDate(new Date()))}.`}</p>
      )}
      <div className="row-actions">
        <Confirm
          label={t`Replace it`}
          isQuiet
          question={t`Get a new address?`}
          yes={t`Get a new one`}
          onYes={() => op('replace_inbox', { clusterId })}
        >{t`The old address stops working right away. Receipts that already came stay.`}</Confirm>
        <Confirm
          label={t`Turn it off`}
          isQuiet
          question={t`Stop taking receipts by email?`}
          yes={t`Turn it off`}
          onYes={() => op('turn_off_inbox', { clusterId })}
        >{t`The address stops working for good. Receipts that already came stay.`}</Confirm>
      </div>
    </Section>
  );
}
