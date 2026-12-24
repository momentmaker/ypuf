import type { ReactNode } from 'react';
import { Sky, useSkyInk } from '../street/Sky.tsx';
import { LanguageSwitch } from './LanguageSwitch.tsx';
import { useDocumentTitle } from './Shell.tsx';

interface PublicPageProps {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
}

/** A page for people without an account, so nothing on it leads into the app. */
export function PublicPage({ title, subtitle, children }: PublicPageProps) {
  const ink = useSkyInk();
  useDocumentTitle(title);
  return (
    <main className="page public" style={ink} data-sky>
      <div className="strip">
        <Sky isStrip />
        <div className="page-title on-sky">
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <LanguageSwitch />
      </div>
      <div className="work">{children}</div>
    </main>
  );
}
