import type { NoticeWay } from '../shared/notices.ts';
import { t } from '../shared/translate.ts';

/** What each way is called, and what a judge asks about it. */
export const WAYS: Record<NoticeWay, { label: string; ask: string }> = {
  hand: { label: t`Handed to a tenant who is 16 or older`, ask: t`Who took it, and where` },
  inside: { label: t`Left inside the home, in plain sight`, ask: t`Where you left it` },
  mail: { label: t`Mail, or a delivery service`, ask: t`The tracking number` },
  email: { label: t`Email, as you agreed in writing`, ask: t`From which address to which` },
  other: { label: t`Another way`, ask: t`What you did` },
};
