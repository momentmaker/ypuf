import { type ReactNode, useState } from 'react';
import type { Moment } from '../../shared/records.ts';
import { CONSENT_VERSION, consentPoints, type Strokes } from '../../shared/signing.ts';
import { t } from '../../shared/translate.ts';
import type { ApiError, Signature } from '../api.ts';
import { Field, Problem } from './Field.tsx';
import { LeadBooklet } from './LeadBooklet.tsx';
import { SignaturePad } from './SignaturePad.tsx';
import './sign-form.css';

interface SignFormProps {
  /** Whose line it is. */
  name: string;
  /** Who to write to for paper instead. Null for the landlord, who sends it. */
  asker: { from: string; contact: string } | null;
  /** The edition of EPA's booklet about lead that they have to open first. */
  booklet?: string | null;
  /** Which walk-through it is, so they can write down what's missing. */
  walk?: Moment | null;
  /** Whether nobody knows yet where their deposit goes. */
  asksAddress?: boolean;
  isBusy: boolean;
  error: ApiError | null;
  onSign: (signature: Signature) => void;
  children?: ReactNode;
}

export function SignForm(props: SignFormProps) {
  const {
    name,
    asker,
    booklet = null,
    walk = null,
    asksAddress = false,
    isBusy,
    error,
    onSign,
    children,
  } = props;
  const [note, setNote] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [typed, setTyped] = useState('');
  const [strokes, setStrokes] = useState<Strokes>([]);
  const [hasAgreed, setAgreed] = useState(false);
  const [hasOpenedBooklet, setOpenedBooklet] = useState(false);
  const needsBooklet = booklet !== null && !hasOpenedBooklet;
  const isReady = typed.trim() !== '' && hasAgreed && !needsBooklet;
  return (
    <form
      className="sign-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSign({
          name: typed.trim(),
          strokes: strokes.length > 0 ? strokes : null,
          consentVersion: CONSENT_VERSION,
          ...(note.trim() !== '' && { note: note.trim() }),
          ...(newAddress.trim() !== '' && { newAddress: newAddress.trim() }),
          ...(hasOpenedBooklet && { hasOpenedBooklet }),
        });
      }}
    >
      {booklet !== null && <LeadBooklet edition={booklet} onOpen={() => setOpenedBooklet(true)} />}
      {walk !== null && (
        <Field
          label={walk === 'in' ? t`Is anything missing?` : t`Do you see something differently?`}
          hint={
            walk === 'in'
              ? t`Such as a scratch, and in which room. If nothing is, leave it empty.`
              : t`Say what, and in which room. If not, leave it empty.`
          }
        >
          {(ids) => (
            <textarea
              {...ids}
              rows={3}
              maxLength={2000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          )}
        </Field>
      )}
      {asksAddress && (
        <Field
          label={t`Where should your deposit go?`}
          hint={t`Your new address. Only your landlord sees it. If you don’t have one yet, leave it empty.`}
        >
          {(ids) => (
            <input
              {...ids}
              maxLength={300}
              autoComplete="street-address"
              value={newAddress}
              onChange={(event) => setNewAddress(event.target.value)}
            />
          )}
        </Field>
      )}
      <Field label={t`Type your full name`} hint={t`You’re signing as ${name}.`}>
        {(ids) => (
          <input
            {...ids}
            required
            maxLength={100}
            autoComplete="name"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        )}
      </Field>
      <div>
        <p className="sign-label">{t`Draw your signature`}</p>
        <SignaturePad strokes={strokes} onDraw={setStrokes} />
        <p className="hint">{t`With a finger or a mouse. If you can’t, leave it empty, and your typed name counts as your signature.`}</p>
      </div>
      <div className="sign-consent">
        <label className="check">
          <input
            type="checkbox"
            required
            checked={hasAgreed}
            onChange={(event) => setAgreed(event.target.checked)}
          />
          {t`I agree to sign this on a screen`}
        </label>
        {asker && (
          <details>
            <summary>{t`What that means`}</summary>
            <ul>
              {consentPoints({ ...asker, hasBooklet: booklet !== null }).map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <div className="form-actions">
        <button type="submit" className="button" disabled={!isReady || isBusy}>
          {isBusy ? t`One moment…` : t`Sign`}
        </button>
        {children}
      </div>
      {needsBooklet && typed.trim() !== '' && hasAgreed && (
        <p role="status">{t`Open the booklet above first. Then you can sign.`}</p>
      )}
      <Problem error={error} />
    </form>
  );
}
