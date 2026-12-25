import { useEffect, useRef, useState } from 'react';
import { plural, t } from '../../shared/translate.ts';
import { asApiError } from '../data.ts';
import { filesIn, sortOut } from '../dropped-files.ts';
import { Icon } from './Icon.tsx';
import './drop-files.css';

interface DropFilesProps {
  /** Such as "Photos and papers". */
  where: string;
  isBusy: boolean;
  onDrop: (files: File[]) => void;
}

/** Browsers say that something is still over the page every third of a second, and some never say that it left. */
const MS_UNTIL_GONE = 600;

const leftOutWords = ([first, ...more]: File[]): string =>
  more.length === 0
    ? t`ypuf keeps photos and PDFs, so it left out ${first?.name ?? ''}.`
    : t`ypuf keeps photos and PDFs, so it left out ${first?.name ?? ''} and ${plural(more.length, 'other')}.`;

/** Takes what somebody drags onto the page from their computer, folders too. */
export function DropFiles({ where, isBusy, onDrop }: DropFilesProps) {
  const [isOver, setOver] = useState(false);
  const [note, setNote] = useState('');
  const latest = useRef({ isBusy, onDrop });
  latest.current = { isBusy, onDrop };
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Some browsers call a picture of the page itself a file, too.
    let isFromHere = false;
    const lift = () => {
      isFromHere = true;
    };
    const land = () => {
      isFromHere = false;
    };
    const isForHere = ({ dataTransfer }: DragEvent) =>
      !isFromHere &&
      dataTransfer?.types.includes('Files') === true &&
      document.querySelector('dialog[open]') === null;
    const over = (event: DragEvent) => {
      if (!isForHere(event)) return;
      event.preventDefault();
      setOver(!latest.current.isBusy);
      clearTimeout(timer);
      timer = setTimeout(() => setOver(false), MS_UNTIL_GONE);
    };
    const drop = async (event: DragEvent) => {
      if (!isForHere(event) || !event.dataTransfer) return;
      event.preventDefault();
      clearTimeout(timer);
      setOver(false);
      if (latest.current.isBusy) return;
      // A browser only hands these out while it tells about the drop.
      const { items, files } = event.dataTransfer;
      const entries = [...items].flatMap((item) => item.webkitGetAsEntry() ?? []);
      const loose = [...files];
      try {
        const { wanted, others } = sortOut(entries.length > 0 ? await filesIn(entries) : loose);
        if (others.length > 0) setNote(leftOutWords(others));
        else setNote(wanted.length === 0 ? t`There was no photo or PDF in there.` : '');
        if (wanted.length > 0) latest.current.onDrop(wanted);
      } catch (error) {
        setNote(asApiError(error).message);
      }
    };
    window.addEventListener('dragstart', lift);
    window.addEventListener('dragend', land);
    // The picture may be gone before anyone lets go of it, and then no dragend gets here.
    window.addEventListener('pointermove', land);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('dragstart', lift);
      window.removeEventListener('dragend', land);
      window.removeEventListener('pointermove', land);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);
  return (
    <>
      <p className="hint drop-note" role="status">
        {note}
      </p>
      {isOver && (
        <div className="drop-here">
          <p>
            <Icon name="photo" size={34} />
            {t`Let go to add them to ${where}`}
          </p>
        </div>
      )}
    </>
  );
}
