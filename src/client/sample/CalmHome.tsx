import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Backdrop, Say } from '../street/Backdrop.tsx';
import { HouseOnLot, MailboxOnLot } from '../street/Lot.tsx';
import { useSky } from '../street/SkyProvider.tsx';
import { LitWindow } from '../ui/Icon.tsx';
import { useMatches } from '../ui/useMatches.ts';
import { useSize } from '../ui/useSize.ts';
import { AddAnything } from './AddAnything.tsx';
import { ASKS, type Ask, DID, HOMES, LATER } from './data.ts';
import { APP, Bar, Lines, PhoneTabs, Sheet } from './Frame.tsx';
import { useSample } from './state.tsx';

const COUNT = ['Nothing', 'One thing', 'Two things', 'Three things', 'Four things'];
const LEAVING_MS = 240;
const NIGHT = -13;
const SUNSET_MS = 3200;
const TICK_MS = 80;

/** Once everything is done, the evening comes. */
function useNightfall(isDone: boolean): void {
  const { sun, showEvening } = useSky();
  const from = useRef(sun.height);
  if (!isDone) from.current = sun.height;
  const isStill = useMatches('(prefers-reduced-motion: reduce)');
  useEffect(() => {
    if (!isDone) return;
    const start = performance.now();
    const first = Math.min(from.current, 4);
    const step = () => {
      const share = isStill ? 1 : Math.min(1, (performance.now() - start) / SUNSET_MS);
      showEvening(first + (NIGHT - first) * share);
      if (share === 1) clearInterval(timer);
    };
    const timer = setInterval(step, TICK_MS);
    return () => {
      clearInterval(timer);
      showEvening(null);
    };
  }, [isDone, isStill, showEvening]);
}

export function CalmHome() {
  const { waiting, done, finish, undo, setAdding } = useSample();
  const { search } = useLocation();
  useEffect(() => {
    if (search === '?add') setAdding(true);
  }, [search, setAdding]);
  const { season } = useSky();
  const [ask] = waiting;
  const isDone = ask === undefined;
  useNightfall(isDone);
  const [leaving, setLeaving] = useState(false);
  const [open, setOpen] = useState<'did' | 'later' | null>(null);
  const [words, { bottom: wordsBottom }] = useSize<HTMLElement>();
  const [scene, { width, height }] = useSize<HTMLUListElement>();
  const isPhone = width > 0 && width <= 760;
  const info = isPhone ? 384 : isDone ? 210 : 338;
  const roomForHouses = height - info - wordsBottom - (isPhone ? 8 : 30);
  const scale = Math.max(0.62, Math.min(isPhone ? 0.95 : 1.2, roomForHouses / 236));
  const street = scene;
  useEffect(() => {
    if (!isPhone) return;
    street.current
      ?.querySelector(`[data-home="${ask?.home ?? 'cedar'}"]`)
      ?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [ask, isPhone, street]);
  const act = (what: Ask, said: string) => {
    setLeaving(true);
    setTimeout(() => {
      finish(what, said);
      setLeaving(false);
    }, LEAVING_MS);
  };
  const last = done.at(-1);
  const style = { '--scale': scale, '--info': `${info}px`, '--lot': `${290 * scale}px` } as CSSProperties;
  return (
    <Backdrop className={`calm ${isDone ? 'asleep all-done' : ''}`} style={style}>
      <Bar name="your property, unf*ed" />
      <main>
        <Say ref={words} isLive>
          <h1>{isDone ? 'All quiet.' : `${COUNT[waiting.length]} today.`}</h1>
          {isDone && <p>That’s it. ypuf wakes you on Thursday, when January’s rent is due.</p>}
          {last && (
            <p>
              {last.words}.{' '}
              <button type="button" onClick={undo}>
                Undo
              </button>
            </p>
          )}
          {!last && (
            <p>
              Since yesterday, two rents came in, and the mortgage is in the books.{' '}
              <button type="button" onClick={() => setOpen('did')}>
                See it
              </button>
            </p>
          )}
        </Say>
        <ul className="street calm-street" ref={scene}>
          {HOMES.map(({ id, name, house, year }) => (
            <li key={id} data-home={id} className={`lot ${ask?.home === id ? 'is-asking' : 'off'}`}>
              <Link to={`${APP}/rentals/oakline`} tabIndex={-1} aria-hidden="true">
                <HouseOnLot house={house} season={season} />
              </Link>
              <div className="info">
                <h2>
                  <Link to={`${APP}/rentals/oakline`}>{name}</Link>
                </h2>
                {isDone && <p>Made {year} this year</p>}
              </div>
            </li>
          ))}
          <li className="lot small off">
            <MailboxOnLot />
            <div className="info" />
          </li>
        </ul>
        {ask && (
          <section className={`ask ${leaving ? 'is-leaving' : ''}`} key={ask.id} aria-live="polite">
            <div className="ask-words">
              <h2>{ask.title}</h2>
              <p>{ask.about}</p>
              <div className="ask-do">
                <button type="button" className="button" onClick={() => act(ask, ask.done)}>
                  {ask.main}
                </button>
                {ask.others.map(({ label, done: said }) => (
                  <button type="button" className="ask-other" key={label} onClick={() => act(ask, said)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {ask.draft && (
              <figure className="ask-draft">
                <figcaption>To {ask.draft.to}</figcaption>
                <blockquote>{ask.draft.words}</blockquote>
              </figure>
            )}
          </section>
        )}
        {isDone && isPhone && (
          <ul className="calm-year">
            <li>Made this year</li>
            {HOMES.map(({ id, name, year }) => (
              <li key={id}>
                <Link to={`${APP}/rentals/oakline`}>{name}</Link>
                <span>{year}</span>
              </li>
            ))}
          </ul>
        )}
        <footer className="ask-foot">
          <p className="ask-windows">
            {ASKS.map(({ id }) => (
              <span key={id} className={done.some((one) => one.ask.id === id) ? 'is-out' : ''}>
                <LitWindow />
              </span>
            ))}
            <span className="unseen">{waiting.length} left</span>
          </p>
          <button type="button" className="ask-later" onClick={() => setOpen('later')}>
            Six more can wait
          </button>
        </footer>
      </main>
      <PhoneTabs />
      <Sheet title="Since yesterday" isOpen={open === 'did'} onClose={() => setOpen(null)}>
        <p className="soft">ypuf did these by itself.</p>
        <Lines lines={DID} />
        <p>
          <Link to={`${APP}/by-itself`} className="text-button">
            What ypuf does by itself
          </Link>
        </p>
      </Sheet>
      <Sheet title="These can wait" isOpen={open === 'later'} onClose={() => setOpen(null)}>
        <p className="soft">ypuf brings each one up when it’s time.</p>
        <Lines lines={LATER} />
      </Sheet>
      <AddAnything />
    </Backdrop>
  );
}
