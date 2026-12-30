import { t } from '../../shared/translate.ts';
import { EverythingMap } from '../ui/EverythingMap.tsx';
import { Page } from '../ui/Shell.tsx';

export function MorePage() {
  return (
    <Page title={t`Everything`}>
      <EverythingMap />
    </Page>
  );
}
