import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { Site } from '../../shared/demo.ts';
import { useSite } from '../site.tsx';
import { PublicPage } from '../ui/PublicPage.tsx';
import './policy.css';
import { isEnglish, t } from '../../shared/translate.ts';

const SINCE = t`December 24, 2026`;

/** Someone who can be named and written to. */
export type RunSite = Site & { runBy: string; contactEmail: string };

interface PolicyPageProps {
  title: string;
  /** The other one of the two. */
  next: { to: string; label: string };
  children: (site: RunSite) => ReactNode;
}

const isRun = (site: Site): site is RunSite => site.runBy !== null && site.contactEmail !== null;

export function PolicyPage({ title, next, children }: PolicyPageProps) {
  const site = useSite();
  if (!site) return <PublicPage title={title}>{null}</PublicPage>;
  if (!isRun(site)) {
    return (
      <PublicPage title={title}>
        <p>{t`Whoever runs this ypuf hasn’t written one. Ask them before you put anything in.`}</p>
        <p className="after">
          <Link to="/">{t`Go to ypuf`}</Link>
        </p>
      </PublicPage>
    );
  }
  return (
    <PublicPage title={title} subtitle={t`In effect since ${SINCE}`}>
      {!isEnglish() && (
        <p className="soft">{t`This is a translation. If it says something else than the English, the English counts.`}</p>
      )}
      <div className="policy">{children(site)}</div>
      <p className="policy-next">
        <Link to={next.to}>{next.label}</Link>
        <Link to="/">{t`Go to ypuf`}</Link>
      </p>
    </PublicPage>
  );
}

export function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      <div>{children}</div>
    </section>
  );
}

export function Mail({ to }: { to: string }) {
  return <a href={`mailto:${to}`}>{to}</a>;
}
