import { type FormEvent, type RefObject, useRef, useState } from 'react';
import { Link } from 'react-router';
import { t } from '../../shared/translate.ts';
import { useAccount, useWritableClusters } from '../account.tsx';
import { DropFiles } from '../ui/DropFiles.tsx';
import { Problem } from '../ui/Field.tsx';
import { NotLoaded } from '../ui/NotLoaded.tsx';
import { OTHER_PLACES } from '../ui/places.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { Answer } from './Answer.tsx';
import './box.css';
import { booksOf, useBooks } from './books.ts';
import { examplesFor } from './examples.ts';
import { type Brought, broughtBy, FileTiles, useBringer, WhatIsIt } from './Files.tsx';
import type { Picked } from './heard.ts';
import { Results } from './Results.tsx';
import { understand } from './understand.ts';

interface BoxProps {
  isOpen: boolean;
  /** Dropped on a page before the box was open. */
  files: File[];
  onClose: () => void;
}

/** Finds what's there and adds what isn't. It says what it understood before it writes anything down. */
export function Box({ isOpen, files, onClose }: BoxProps) {
  const canWrite = useWritableClusters().length > 0;
  const input = useRef<HTMLInputElement>(null);
  return (
    <Sheet
      title={canWrite ? t`Add or find anything` : t`Find anything`}
      isOpen={isOpen}
      onClose={onClose}
      className="box-sheet"
      startAt={input}
    >
      <Inside files={files} input={input} onClose={onClose} />
    </Sheet>
  );
}

interface InsideProps extends Pick<BoxProps, 'files' | 'onClose'> {
  input: RefObject<HTMLInputElement | null>;
}

function Inside({ files, input, onClose }: InsideProps) {
  const { clusters } = useAccount();
  const writable = useWritableClusters();
  const canWrite = writable.length > 0;
  const { books, errors } = useBooks(clusters.map(({ id }) => id));
  const [typed, setTyped] = useState('');
  const [picked, setPicked] = useState<Picked>({});
  const [chosen, setChosen] = useState(0);
  const [brought, setBrought] = useState<Brought | null>(files.length > 0 ? broughtBy(files) : null);
  const bringer = useBringer(onClose);
  const answer = useRef<HTMLDivElement>(null);
  const own =
    books &&
    booksOf(
      books,
      writable.map(({ id }) => id),
    );
  const readings = own && canWrite ? understand(typed, own, picked) : [];
  const isEmpty = typed.trim() === '';
  const type = (words: string) => {
    setTyped(words);
    setChosen(0);
    if (words.trim() === '') setPicked({});
  };
  /** A link opens right away. A change waits for its own button, so nobody writes down what they didn't read. */
  const goToAnswer = (event: FormEvent) => {
    event.preventDefault();
    const next = answer.current?.querySelector<HTMLElement>(
      'select:invalid, input:invalid, .button, section:not([aria-busy="true"]) a',
    );
    if (next instanceof HTMLAnchorElement) next.click();
    else next?.focus();
  };
  const takeIn = (some: Brought | null) => {
    const [only, ...others] = writable;
    if (some?.as && only && others.length === 0) void bringer.bring(some.as, some.files, only.id);
    else setBrought(some);
  };
  if (brought) {
    return (
      <WhatIsIt
        brought={brought}
        bringer={bringer}
        books={own}
        clusters={writable}
        onBring={takeIn}
        onClose={onClose}
      />
    );
  }
  return (
    <>
      {canWrite && (
        <DropFiles
          where="ypuf"
          isBusy={false}
          takesStatements
          onDrop={(dropped) => takeIn(broughtBy(dropped))}
        />
      )}
      <form onSubmit={goToAnswer}>
        <input
          ref={input}
          className="input box-type"
          aria-label={canWrite ? t`Add or find anything` : t`Find anything`}
          placeholder={canWrite ? t`In your own words` : t`A name, a street, an amount…`}
          autoComplete="off"
          enterKeyHint={readings.length > 0 ? 'next' : 'search'}
          maxLength={200}
          value={typed}
          onChange={(event) => type(event.target.value)}
        />
      </form>
      <NotLoaded reads={errors} />
      <Problem error={bringer.error} />
      {isEmpty ? (
        <>
          {own && canWrite && (
            <Examples
              examples={examplesFor(own)}
              onTry={(words) => {
                type(words);
                input.current?.focus();
              }}
            />
          )}
          {canWrite && <FileTiles isBusy={bringer.isBusy} onBring={takeIn} onClose={onClose} />}
          <ul className="box-places">
            {OTHER_PLACES.map(({ to, label }) => (
              <li key={to}>
                <Link to={to} className="text-button" onClick={onClose}>
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div ref={answer} className="box-answer">
          {own && (
            <Answer
              key={typed}
              readings={readings}
              chosen={chosen}
              onChoose={setChosen}
              books={own}
              clusters={writable}
              picked={picked}
              onPick={setPicked}
              onClose={onClose}
            />
          )}
          <Results
            typed={typed}
            books={books}
            canWrite={canWrite}
            isBelow={readings.length > 0}
            onOpen={onClose}
          />
        </div>
      )}
    </>
  );
}

function Examples({ examples, onTry }: { examples: string[]; onTry: (words: string) => void }) {
  if (examples.length === 0) return null;
  return (
    <section className="box-examples">
      <h3>{t`For example`}</h3>
      <ul>
        {examples.map((words) => (
          <li key={words}>
            <button type="button" className="text-button" onClick={() => onTry(words)}>
              {words}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
