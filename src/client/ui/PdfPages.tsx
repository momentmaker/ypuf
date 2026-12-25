import { type ReactNode, useEffect, useRef, useState } from 'react';
import { t } from '../../shared/translate.ts';
import type { ApiError } from '../api.ts';
import { asApiError } from '../data.ts';
import { type OpenPdf, openPdf, type PdfPage } from '../pdf-viewer.ts';
import { Problem } from './Field.tsx';
import './pdf-pages.css';

interface PdfPagesProps {
  url: string;
  onOpen?: (pdf: OpenPdf) => void;
  /** On a phone, shows it larger than the screen from the start. */
  startsBig?: boolean;
  /** What lies on top of a page. The first one is 0. */
  children?: (index: number, page: PdfPage) => ReactNode;
}

/** A PDF as it is, page by page, because a phone shows only the first page of one inside a website. */
export function PdfPages({ url, onOpen, startsBig = false, children }: PdfPagesProps) {
  const [isBig, setBig] = useState(startsBig);
  const [pdf, setPdf] = useState<OpenPdf | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const opened = useRef(onOpen);
  opened.current = onOpen;
  useEffect(() => {
    let isCurrent = true;
    let close = () => {};
    setPdf(null);
    setError(null);
    openPdf(url).then(
      (found) => {
        close = found.close;
        if (!isCurrent) return close();
        setPdf(found);
        opened.current?.(found);
      },
      (thrown: unknown) => isCurrent && setError(asApiError(thrown)),
    );
    return () => {
      isCurrent = false;
      close();
    };
  }, [url]);
  if (error) return <Problem error={error} />;
  if (!pdf) return <p className="soft" role="status">{t`Opening the PDF…`}</p>;
  return (
    <div className={`pdf-viewer ${isBig ? 'big' : ''}`}>
      <p className="pdf-zoom">
        <button type="button" className="text-button" onClick={() => setBig(!isBig)}>
          {isBig ? t`Show the whole width` : t`Show it bigger`}
        </button>
      </p>
      <div className="pdf-scroll">
        <div className="pdf-pages" lang="en">
          {pdf.pages.map((page, i) => (
            <OnePage key={i} page={page} label={t`Page ${i + 1} of ${pdf.pages.length}`}>
              {children?.(i, page)}
            </OnePage>
          ))}
        </div>
      </div>
    </div>
  );
}

/** How far from the screen a page gets drawn, and forgotten again, because a phone has no room for a long lease. */
const AHEAD = '1200px';

function OnePage({ page, label, children }: { page: PdfPage; label: string; children: ReactNode }) {
  const frame = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [words, setWords] = useState('');
  useEffect(() => {
    const [onScreen, picture] = [frame.current, canvas.current];
    if (!onScreen || !picture) return;
    let cancel: (() => void) | null = null;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) {
          cancel?.();
          cancel = null;
          picture.width = 0;
          return;
        }
        if (cancel) return;
        const drawing = page.draw(picture, onScreen.clientWidth);
        cancel = drawing.cancel;
        drawing.done.catch(console.error);
      },
      { rootMargin: AHEAD },
    );
    observer.observe(onScreen);
    page.text().then(setWords, console.error);
    return () => {
      observer.disconnect();
      cancel?.();
    };
  }, [page]);
  return (
    <section
      className="pdf-page"
      ref={frame}
      aria-label={label}
      style={{ aspectRatio: `${page.width} / ${page.height}` }}
    >
      <canvas ref={canvas} aria-hidden />
      <p className="unseen">{words}</p>
      {children}
    </section>
  );
}
