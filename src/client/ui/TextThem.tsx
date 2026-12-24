import { useState } from 'react';
import { firstNamesOf } from '../../shared/letters.ts';
import { textLink } from '../links.ts';

interface TextThemProps {
  phones: { name: string; phone: string }[];
  body: string;
  /** Puts it on the record. Only the owner knows whether the text went out. */
  onSent: () => void;
  isBusy: boolean;
}

/** Opens the owner's own texting app with the words already in it. */
export function TextThem({ phones, body, onSent, isBusy }: TextThemProps) {
  const [hasOpened, setOpened] = useState(false);
  return (
    <>
      {phones.map(({ name, phone }) => (
        <a key={phone} className="button quiet" href={textLink(phone, body)} onClick={() => setOpened(true)}>
          Text {firstNamesOf([{ name, email: null, phone }])}
        </a>
      ))}
      {hasOpened && (
        <button type="button" className="text-button" disabled={isBusy} onClick={onSent}>
          It’s sent
        </button>
      )}
    </>
  );
}
