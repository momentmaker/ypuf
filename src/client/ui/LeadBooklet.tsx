import { useState } from 'react';
import { bookletPath } from '../../shared/lead.ts';
import { t } from '../../shared/translate.ts';
import { PdfPages } from './PdfPages.tsx';
import './lead-booklet.css';
import './sign-form.css';

interface LeadBookletProps {
  edition: string;
  onOpen: () => void;
}

/** EPA's booklet, right where they sign. Opening it here once shows that they can, which the law asks for. */
export function LeadBooklet({ edition, onOpen }: LeadBookletProps) {
  const [isOpen, setOpen] = useState(false);
  return (
    <div>
      <p className="sign-label">{t`Before you sign, open this booklet`}</p>
      <p className="hint">{t`It’s about lead in older homes, and everyone who rents a home from before 1978 gets it. You have it in your email, too.`}</p>
      <button
        type="button"
        className="button quiet booklet-toggle"
        aria-expanded={isOpen}
        onClick={() => setOpen(!isOpen)}
      >
        {isOpen ? t`Close the booklet` : t`Open the booklet`}
      </button>
      {isOpen && (
        <section className="booklet" aria-label={t`Booklet about lead`}>
          <PdfPages url={bookletPath(edition)} onOpen={onOpen} />
        </section>
      )}
    </div>
  );
}
