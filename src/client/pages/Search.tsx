import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { listOf } from '../../shared/format.ts';
import { FOUND_KINDS, type Found, type FoundKind } from '../../shared/search.ts';
import { t } from '../../shared/translate.ts';
import { useRead } from '../data.ts';
import { tx } from '../rich.tsx';
import { Problem } from '../ui/Field.tsx';
import { FoundRow, KINDS } from '../ui/FoundRow.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';

const FEWEST_LETTERS = 2;
const MS_BEFORE_LOOKING = 250;

/** Kept with the page and not in its address, because addresses end up in logs and this can be a tenant's name. */
export interface Asked {
  query: string;
}

export function SearchPage() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const asked = (state as Asked | null)?.query ?? '';
  const [typed, setTyped] = useState(asked);
  const query = typed.trim();
  const lastAsked = useRef(asked);
  useEffect(() => {
    // Somebody came here again with other words, from the box.
    if (asked !== lastAsked.current) {
      lastAsked.current = asked;
      setTyped(asked);
      return;
    }
    const timer = setTimeout(() => {
      if (query === asked) return;
      lastAsked.current = query;
      navigate('.', { replace: true, state: { query } satisfies Asked });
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
  if (found.length === 0) return null;
  return (
    <Section title={KINDS[kind].title} className="found">
      <ul className="rows">
        {found.map((one) => (
          <FoundRow key={one.id} one={one} />
        ))}
      </ul>
    </Section>
  );
}
