import { type FormEvent, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Icon } from '../ui/Icon.tsx';
import { Sheet } from './Frame.tsx';
import { useSample } from './state.tsx';
import { EXAMPLES, type Understood, understand } from './understand.ts';

const READING_MS = 1500;

const FILES: { label: string; icon: 'photo' | 'document' | 'bills'; found: Understood }[] = [
  {
    label: 'A photo of a receipt',
    icon: 'photo',
    found: {
      title: 'Pecan Hardware, $61.27',
      about: 'Smoke alarms and batteries. Supplies, Fourth Street, December 21.',
      save: 'Add the expense',
    },
  },
  {
    label: 'A signed lease',
    icon: 'document',
    found: {
      title: 'A lease for Unit C, from January 9',
      about: 'Nora Whitfield, $1,525.00 a month, $1,525.00 deposit. Nothing in it looks unclear.',
      save: 'Add the lease',
    },
  },
  {
    label: 'A file from your bank',
    icon: 'bills',
    found: {
      title: '14 lines from your bank',
      about: 'ypuf knows 12 of them: 4 rents, 1 mortgage, 7 costs. It asks you about the other 2.',
      save: 'Put the 12 in the books',
    },
  },
];

/** One box for everything: it finds what's there, adds what isn't, and says what it understood before it does. */
export function AddAnything() {
  const { isAdding, setAdding, setNote } = useSample();
  const navigate = useNavigate();
  const [typed, setTyped] = useState('');
  const [file, setFile] = useState<Understood | null>(null);
  const [isReading, setReading] = useState(false);
  const found = file ?? understand(typed);
  useEffect(() => {
    if (isAdding) return;
    setTyped('');
    setFile(null);
    setReading(false);
  }, [isAdding]);
  useEffect(() => {
    if (!isReading) return;
    const timer = setTimeout(() => setReading(false), READING_MS);
    return () => clearTimeout(timer);
  }, [isReading]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!found || isReading) return;
    if (found.save) setNote(`${found.title}. Done.`);
    setAdding(false);
    if (found.to) navigate(found.to);
  };
  const read = (what: Understood) => {
    setTyped('');
    setFile(what);
    setReading(true);
  };
  return (
    <Sheet title="Add or find anything" isOpen={isAdding} onClose={() => setAdding(false)}>
      <form onSubmit={submit}>
        <input
          className="input calm-type"
          aria-label="Type it"
          placeholder="Marcus paid 1450"
          // biome-ignore lint/a11y/noAutofocus: the box opened to be typed in
          autoFocus
          autoComplete="off"
          value={typed}
          onChange={(event) => {
            setFile(null);
            setTyped(event.target.value);
          }}
        />
        <div className={`calm-found ${isReading ? 'is-reading' : ''}`} aria-live="polite">
          {isReading && <p className="soft">Reading it…</p>}
          {!isReading && found && (
            <>
              <p className="calm-found-title">{found.title}</p>
              <p className="soft">{found.about}</p>
              <button type="submit" className={found.save ? 'button' : 'button quiet'}>
                {found.save ?? 'Open it'}
              </button>
            </>
          )}
          {!isReading && !found && (
            <>
              <p className="soft">Or try one of these:</p>
              <ul className="calm-examples">
                {EXAMPLES.map((words) => (
                  <li key={words}>
                    <button type="button" className="text-button" onClick={() => setTyped(words)}>
                      {words}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <ul className="calm-files">
          {FILES.map(({ label, icon, found: what }) => (
            <li key={label}>
              <button type="button" onClick={() => read(what)}>
                <Icon name={icon} />
                {label}
              </button>
            </li>
          ))}
        </ul>
      </form>
    </Sheet>
  );
}
