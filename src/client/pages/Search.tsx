import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { dayName, listOf, localDate } from '../../shared/format.ts';
import { dollars } from '../../shared/money.ts';
import { FOUND_KINDS, type Found, type FoundKind } from '../../shared/search.ts';
import { known, t } from '../../shared/translate.ts';
import { useRead } from '../data.ts';
import { expensesPath } from '../links.ts';
import { tx } from '../rich.tsx';
import { Problem } from '../ui/Field.tsx';
import { fileUrl } from '../ui/FileThumb.tsx';
import { Icon } from '../ui/Icon.tsx';
import type { IconName } from '../ui/icon-paths.ts';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';

const KINDS: Record<FoundKind, { title: string; icon: IconName }> = {
  property: { title: t`Rentals`, icon: 'properties' },
  lease: { title: t`Tenants`, icon: 'rent' },
  expense: { title: t`Expenses`, icon: 'expenses' },
  bill: { title: t`Bills`, icon: 'bills' },
  repair: { title: t`Repairs`, icon: 'repairs' },
  equipment: { title: t`House book`, icon: 'properties' },
  vendor: { title: t`People you call`, icon: 'repairs' },
  listing: { title: t`For rent`, icon: 'listings' },
  file: { title: t`Photos and papers`, icon: 'files' },
};

function pathTo({ kind, id, clusterId, propertyId, on }: Found): string {
  if (kind === 'equipment') return `/properties/${propertyId}#book`;
  if (kind === 'property') return `/properties/${id}`;
  if (kind === 'lease') return `/leases/${id}`;
  if (kind === 'expense') {
    return expensesPath({ cluster: clusterId, year: Number(on?.slice(0, 4)), expense: id });
  }
  if (kind === 'bill') return `/bills?${new URLSearchParams({ cluster: clusterId })}`;
  if (kind === 'repair') return `/repairs/${id}`;
  if (kind === 'vendor') return `/repairs?${new URLSearchParams({ cluster: clusterId })}#people`;
  if (kind === 'listing') return `/listings/${id}`;
  return fileUrl(id);
}

const FEWEST_LETTERS = 2;
const MS_BEFORE_LOOKING = 250;

/** Kept with the page and not in its address, because addresses end up in logs and this can be a tenant's name. */
interface Asked {
  query: string;
}

export function SearchPage() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const asked = (state as Asked | null)?.query ?? '';
  const [typed, setTyped] = useState(asked);
  const query = typed.trim();
  useEffect(() => {
    const timer = setTimeout(() => {
      if (query !== asked) navigate('.', { replace: true, state: { query } satisfies Asked });
    }, MS_BEFORE_LOOKING);
    return () => clearTimeout(timer);
  }, [query, asked, navigate]);
  const { data, error } = useRead('search', asked.length >= FEWEST_LETTERS ? { query: asked } : null);
  return (
    <Page title={t`Search`}>
      <search className="search">
        <Icon name="search" />
        <input
          type="search"
          aria-label={t`Search`}
          placeholder={t`A name, a street, an amount…`}
          maxLength={100}
          autoComplete="off"
          enterKeyHint="search"
          // biome-ignore lint/a11y/noAutofocus: the person just asked to search
          autoFocus
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
      </search>
      {query.length < FEWEST_LETTERS && (
        <p className="soft after">{t`Finds expenses, tenants, vendors, repairs, bills, and papers. Try a store, a phone number, 86.42, or 2026-06-15.`}</p>
      )}
      <Problem error={error} />
      <div aria-live="polite">
        {data && data.found.length === 0 && <p className="nothing">{tx`Nothing with “${asked}” in it.`}</p>}
      </div>
      {data &&
        FOUND_KINDS.map((kind) => (
          <OfOneKind key={kind} kind={kind} found={data.found.filter((one) => one.kind === kind)} />
        ))}
      {data && data.hasMore.length > 0 && (
        <p className="soft after">
          {t`There’s more under ${listOf(data.hasMore.map((kind) => KINDS[kind].title))}. Add a word to find it.`}
        </p>
      )}
    </Page>
  );
}

function OfOneKind({ kind, found }: { kind: FoundKind; found: Found[] }) {
  const { title, icon } = KINDS[kind];
  if (found.length === 0) return null;
  return (
    <Section title={title} className="found">
      <ul className="rows">
        {found.map((one) => (
          <li key={one.id} className="row">
            <Icon name={icon} />
            <span className="grow">
              {kind === 'file' ? (
                <a href={pathTo(one)} className="name" target="_blank" rel="noreferrer">
                  {one.title}
                </a>
              ) : (
                <Link to={pathTo(one)} className="name">
                  {known(one.title)}
                </Link>
              )}
              <span className="soft">{aboutIt(one)}</span>
            </span>
            {one.amount !== null && <span className="number">{dollars(one.amount)}</span>}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function aboutIt({ kind, detail, place, on }: Found): string {
  const today = localDate(new Date());
  const day = on === null ? null : dayName(on, today);
  const when = day && (kind === 'lease' ? t`since ${day}` : kind === 'bill' ? t`due ${day}` : day);
  return [detail, place, when].filter(Boolean).join(t`, `);
}
