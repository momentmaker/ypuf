import { type ReactNode, useState } from 'react';
import { daysWords } from '../../shared/format.ts';
import { dollars } from '../../shared/money.ts';
import { t } from '../../shared/translate.ts';
import type { PartOfMonth } from '../lease-draft.ts';
import { tx } from '../rich.tsx';
import { Field } from './Field.tsx';

interface PartMonthProps {
  part: PartOfMonth;
  /** Empty for the amount by days. */
  typed: string;
  onChange: (typed: string) => void;
  /** Says it before anybody changes it. */
  children: ReactNode;
  fieldClass: string;
}

/** ypuf counts the days by itself. The owner only touches this when they agreed on something else. */
export function PartMonth({ part, typed, onChange, children, fieldClass }: PartMonthProps) {
  const [isOpen, setOpen] = useState(typed !== '');
  if (!isOpen) {
    return (
      <p className="hint wide">
        {tx`${children} ${<button type="button" className="text-button" onClick={() => setOpen(true)}>{t`Change it`}</button>}`}
      </p>
    );
  }
  const days = daysWords(part.days);
  return (
    <Field
      label={t`Rent for ${days}`}
      hint={t`Leave it empty for ${dollars(part.amount)}.`}
      className={fieldClass}
    >
      {(ids) => (
        <input
          {...ids}
          className="amount"
          inputMode="decimal"
          placeholder={part.amount}
          value={typed}
          // biome-ignore lint/a11y/noAutofocus: the person just asked to change it
          autoFocus
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </Field>
  );
}
