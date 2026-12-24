import { Fragment, type ReactNode } from 'react';
import { translationOf } from '../shared/translate.ts';

/** Like `t`, for a sentence with links or other elements in it: tx`Read ${<a href="/terms">the terms</a>}.` */
export function tx(parts: TemplateStringsArray, ...values: ReactNode[]): ReactNode {
  const pieces =
    translationOf(parts)?.map((piece) => (typeof piece === 'string' ? piece : values[piece.index])) ??
    parts.flatMap((part, i) => (i === 0 ? [part] : [values[i - 1], part]));
  return pieces.map((piece, i) => <Fragment key={i}>{piece}</Fragment>);
}
