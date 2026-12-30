import { useRef } from 'react';
import { Link } from 'react-router';
import { placeWords } from '../../shared/buildings.ts';
import { t } from '../../shared/translate.ts';
import { useRead } from '../data.ts';
import type { Asked } from '../pages/Search.tsx';
import { leavingWords, namesOf, standingWords } from '../rent.ts';
import { tx } from '../rich.tsx';
import { FoundRow } from '../ui/FoundRow.tsx';
import { Icon, LitWindow } from '../ui/Icon.tsx';
import { NotLoaded } from '../ui/NotLoaded.tsx';
import { Thing } from '../ui/Thing.tsx';
import { useSettled } from '../ui/useSettled.ts';
import './box.css';
import type { Books } from './heard.ts';
import { knownIn, pagesFor, searchWords } from './look.ts';
import { isQuestion } from './vocabulary.ts';

const FEWEST_LETTERS = 2;
const MOST_LETTERS = 100;
const MS_BEFORE_LOOKING = 250;
const MOST_ROWS = 6;
/** Below something new, only what could be the same thing. */
const MOST_BELOW = 3;

/** Says more than one thing, as in "Marcus paid 1450, will pay the rest Friday". */
const isTwoThings = (typed: string): boolean =>
  /\S\s*(?:[,.;，。；]|\b(?:and|but)\b)\s*\S+\s+\S/i.test(typed) && !isQuestion(typed);

interface ResultsProps {
  typed: string;
  /** Null while they load. */
  books: Books | null;
  canWrite: boolean;
  /** The words are something to write down, so this only says what's there already. */
  isBelow: boolean;
  onOpen: () => void;
}

export function Results({ typed, books, canWrite, isBelow, onOpen }: ResultsProps) {
  const now = searchWords(typed).slice(0, MOST_LETTERS);
  const query = useSettled(now, MS_BEFORE_LOOKING);
  const search = useRead('search', query.length >= FEWEST_LETTERS ? { query } : null);
  const latest = useRef(search.data);
  if (search.data) latest.current = search.data;
  const isCurrent = query === now && (search.data !== undefined || query.length < FEWEST_LETTERS);
  const answer = now.length < FEWEST_LETTERS ? undefined : latest.current;
  const known = books && !isBelow ? knownIn(typed, books) : { leases: [], places: [] };
  const pages = books && !isBelow ? pagesFor(typed, { ...books, canWrite }) : [];
  const shown = new Set([
    ...known.leases.map(({ id }) => id),
    ...known.places.map((place) => place.propertyId),
  ]);
  const others = answer?.found.filter(({ id }) => !shown.has(id)) ?? [];
  const most = isBelow ? MOST_BELOW : Math.max(0, MOST_ROWS - pages.length - shown.size);
  const found = others.slice(0, most);
  const hasMore = others.length > found.length || (answer?.hasMore.length ?? 0) > 0;
  const isEmpty = pages.length + shown.size + found.length === 0;
  const hint = canWrite && !isBelow && isCurrent && isTwoThings(typed) && (
    <p className="soft box-hint">{t`To write something down, say one thing at a time.`}</p>
  );
  if (isEmpty) {
    if (search.error) return <NotLoaded reads={[search]} />;
    if (books === null || isBelow || !isCurrent || now === '') return null;
    return (
      <>
        <p className="nothing" role="status">{tx`Nothing with “${now}” in it.`}</p>
        {hint}
      </>
    );
  }
  return (
    <section
      className={isBelow ? 'box-more' : 'box-found'}
      aria-busy={!isCurrent && shown.size + pages.length === 0}
    >
      {isBelow && <h3>{t`Already in your books`}</h3>}
      <ul className="rows">
        {pages.map(({ to, label, thing }) => (
          <li key={to} className="row">
            <Thing name={thing} size={34} />
            <span className="grow">
              <Link to={to} className="name" onClick={onOpen}>
                {label}
              </Link>
            </span>
          </li>
        ))}
        {known.places.map(({ propertyId, name, street }) => (
          <li key={propertyId} className="row">
            <Icon name="properties" />
            <span className="grow">
              <Link to={`/properties/${propertyId}`} className="name" onClick={onOpen}>
                {name}
              </Link>
              {street !== name && <span className="soft">{street}</span>}
            </span>
          </li>
        ))}
        {books &&
          known.leases.map((lease) => (
            <li key={lease.id} className="row">
              {lease.isLate ? <LitWindow /> : <Icon name="rent" />}
              <span className="grow">
                <Link to={`/leases/${lease.id}`} className="name" onClick={onOpen}>
                  {namesOf(lease.tenants)}
                </Link>
                <span className="soft">
                  {`${placeWords(lease.place)}${leavingWords(lease, books.today)}`}
                  {t`. `}
                  {standingWords(lease, books.today)}
                </span>
              </span>
            </li>
          ))}
        {found.map((one) => (
          <FoundRow key={one.id} one={one} onOpen={onOpen} />
        ))}
      </ul>
      {hint}
      {hasMore && (
        <Link to="/search" state={{ query: now } satisfies Asked} className="text-button" onClick={onOpen}>
          {t`Everything with “${now}”`}
        </Link>
      )}
    </section>
  );
}
