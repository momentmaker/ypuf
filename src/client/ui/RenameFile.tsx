import { type FormEvent, useState } from 'react';
import { t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction } from '../data.ts';
import { renamed, splitName } from '../file-names.ts';
import { Problem } from './Field.tsx';
import './rename-file.css';

interface RenameFileProps {
  file: { id: string; name: string };
  onDone: () => void;
}

/** Takes the place of the name while somebody types a new one. */
export function RenameFile({ file: { id: fileId, name }, onDone }: RenameFileProps) {
  const { words, ending } = splitName(name);
  const [typed, setTyped] = useState(words);
  const save = useAction((next: string) => op('update_file', { fileId, name: next }));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const next = renamed(name, typed);
    if (next === name || (await save.run(next))) onDone();
  };
  return (
    <form
      className="rename-file"
      onSubmit={submit}
      onKeyDown={(event) => {
        // Escape would close the photo behind it, and the arrows would leaf through the photos.
        event.stopPropagation();
        // While somebody types Chinese, Escape only puts away the suggestions.
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        onDone();
      }}
    >
      <input
        className="input"
        aria-label={t`New name`}
        // biome-ignore lint/a11y/noAutofocus: somebody just tapped "Rename", and this is what they want to type in
        autoFocus
        required
        maxLength={200 - ending.length}
        value={typed}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setTyped(event.target.value)}
      />
      <button type="submit" className="button" disabled={save.isBusy || typed.trim() === ''}>
        {save.isBusy ? t`Saving…` : t`Save`}
      </button>
      <button type="button" className="text-button" onClick={onDone}>
        {t`Never mind`}
      </button>
      <Problem error={save.error} />
    </form>
  );
}
