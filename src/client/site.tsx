import { createContext, type ReactNode, use, useEffect, useState } from 'react';
import type { Site } from '../shared/demo.ts';
import { readSite } from './api.ts';

const PRIVATE: Site = {
  isDemo: false,
  isOpen: false,
  isOpeningSoon: false,
  readsReceipts: false,
  looksUpRents: false,
  contactEmail: null,
  sourceUrl: null,
  runBy: null,
  lawOf: null,
};

const SiteContext = createContext<Site | null>(null);

/** What kind of ypuf this is. Null until the server has said. */
export function useSite(): Site | null {
  return use(SiteContext);
}

export function SiteProvider({ children }: { children: ReactNode }) {
  const [site, setSite] = useState<Site | null>(null);
  useEffect(() => {
    readSite().then(setSite, () => setSite(PRIVATE));
  }, []);
  return <SiteContext value={site}>{children}</SiteContext>;
}
