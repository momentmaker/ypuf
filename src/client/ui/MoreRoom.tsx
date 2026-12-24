import { t } from '../../shared/translate.ts';
import { tx } from '../rich.tsx';

/** Where to turn for more properties than the account comes with. */
export function MoreRoom({ contactEmail }: { contactEmail: string | null }) {
  if (!contactEmail) return t`Ask whoever runs this site for more.`;
  return (
    <>{tx`Write to ${<a href={`mailto:${contactEmail}?subject=More%20properties`}>{contactEmail}</a>} and we’ll make room.`}</>
  );
}
