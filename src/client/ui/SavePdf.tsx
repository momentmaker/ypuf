import type { Paper } from '../../shared/papers/paper.ts';
import type { SignedAs } from '../../shared/papers/pdf.ts';
import { t } from '../../shared/translate.ts';
import { useAction } from '../data.ts';
import { savePdf } from '../save-pdf.ts';
import { Problem } from './Field.tsx';

interface SavePdfProps {
  paper: Paper;
  name: string;
  /** What stands on the lines to sign. */
  signatures?: SignedAs[];
  className?: string;
}

/** ypuf draws it, because a browser that prints to a PDF adds the date and the address of the page. */
export function SavePdf({ paper, name, signatures = [], className = 'button' }: SavePdfProps) {
  const save = useAction(
    () =>
      savePdf(name, async (fonts) =>
        (await import('../../shared/papers/pdf.ts')).paperPdf(paper, fonts, signatures),
      ),
    async () => {},
  );
  return (
    <>
      <button type="button" className={className} disabled={save.isBusy} onClick={() => save.run()}>
        {save.isBusy ? t`One moment…` : t`Save as PDF`}
      </button>
      <Problem error={save.error} />
    </>
  );
}
