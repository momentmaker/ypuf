import { t } from '../../shared/translate.ts';
import type { Doubt } from '../receipt-draft.ts';
import { LitWindow } from './Icon.tsx';

const DOUBT_WORDS: Record<Doubt, string> = { check: t`Check this`, missing: t`Couldn’t find it` };

/** Sits in the label, so that a screen reader says it, too. */
export function DoubtMark({ doubt }: { doubt: Doubt | undefined }) {
  if (!doubt) return null;
  return (
    <span className="doubt">
      <LitWindow />
      {DOUBT_WORDS[doubt]}
    </span>
  );
}
