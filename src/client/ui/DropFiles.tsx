import { useEffect, useRef, useState } from 'react';
import { plural, t } from '../../shared/translate.ts';
import { asApiError } from '../data.ts';
import { bringsFiles } from '../dragged.ts';
import { filesIn, sortOut } from '../dropped-files.ts';
import { Icon } from './Icon.tsx';
import './drop-files.css';

interface DropFilesProps {
  /** Such as "Photos and papers". */
  where: string;
  isBusy: boolean;
  /** Also a file from a bank, which nothing keeps. */
  takesStatements?: boolean;
  /** Only while nothing else on the page takes files. */
  isLast?: boolean;
  onDrop: (files: File[]) => void;
}

/** Everything on the page that takes files. What came up most recently gets them. */
const takers: object[] = [];

/** Browsers say that something is still over the page every third of a second, and some never say that it left. */
const MS_UNTIL_GONE = 600;

const leftOutWords = ([first, ...more]: File[]): string =>
  more.length === 0
    ? t`ypuf keeps photos and PDFs, so it left out ${first?.name ?? ''}.`
    : t`ypuf keeps photos and PDFs, so it left out ${first?.name ?? ''} and ${plural(more.length, 'other')}.`;

/** Takes what somebody drags onto the page from their computer, folders too. */
export function DropFiles({
  where,
  isBusy,
  takesStatements = false,
  isLast = false,
  onDrop,
}: DropFilesProps) {
  const [isOver, setOver] = useState(false);
  const [note, setNote] = useState('');
  const place = useRef<HTMLParagraphElement>(null);
  const latest = useRef({ isBusy, onDrop });
  latest.current = { isBusy, onDrop };
  useEffect(() => {
    const me = {};
    if (isLast) takers.unshift(me);
    else takers.push(me);
    const isMine = () => takers.at(-1) === me;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const over = (event: DragEvent) => {
      if (!bringsFiles(event, place.current) || !isMine()) return;
      event.preventDefault();
      setOver(!latest.current.isBusy);
      clearTimeout(timer);
      timer = setTimeout(() => setOver(false), MS_UNTIL_GONE);
    };
    const drop = async (event: DragEvent) => {
      if (!bringsFiles(event, place.current) || !event.dataTransfer || !isMine()) return;
      event.preventDefault();
      clearTimeout(timer);
      setOver(false);
      if (latest.current.isBusy) return;
      // A browser only hands these out while it tells about the drop.
      const { items, files } = event.dataTransfer;
      const entries = [...items].flatMap((item) => item.webkitGetAsEntry() ?? []);
      const loose = [...files];
      try {
        const { wanted, others } = sortOut(entries.length > 0 ? await filesIn(entries) : loose, {
          takesStatements,
        });
        if (others.length > 0) setNote(leftOutWords(others));
        else setNote(wanted.length === 0 ? t`There was no photo or PDF in there.` : '');
        if (wanted.length > 0) latest.current.onDrop(wanted);
      } catch (error) {
        setNote(asApiError(error).message);
      }
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      takers.splice(takers.indexOf(me), 1);
      clearTimeout(timer);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, [isLast, takesStatements]);
  return (
    <>
      <p ref={place} className="hint drop-note" role="status">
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
