import { type FormEvent, useState } from 'react';
import { t } from '../../shared/translate.ts';
import { auth } from '../api.ts';
import { useAction } from '../data.ts';
import { Backdrop, Say } from '../street/Backdrop.tsx';
import { Problem } from '../ui/Field.tsx';
import { useDocumentTitle } from '../ui/Shell.tsx';
import './sign-in.css';

/** Asked once, before anything goes out. Without a name, tenants would get the owner’s email address under a text. */
export function YourNamePage() {
  useDocumentTitle(t`Your name`);
  const [name, setName] = useState('');
  const save = useAction(() => auth.rename(name.trim()));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() !== '') void save.run();
  };
  return (
    <Backdrop className="sign-in">
      <header className="top-bar on-sky">
        <span className="name">ypuf</span>
      </header>
      <main>
        <Say>
          <h1>{t`What’s your name?`}</h1>
          <p>{t`Your tenants see it under what you write to them, and on their papers.`}</p>
          <form onSubmit={submit}>
            <label>
              <span className="unseen">{t`Your name`}</span>
              <input
                className="input"
                name="name"
                autoComplete="name"
                maxLength={100}
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <button type="submit" className="button" disabled={save.isBusy}>
              {save.isBusy ? t`Saving…` : t`That’s me`}
            </button>
          </form>
          <Problem error={save.error} />
        </Say>
      </main>
    </Backdrop>
  );
}
