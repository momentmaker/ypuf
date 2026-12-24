import type { Sticker } from '../../shared/repairs.ts';
import { alsoKnows } from '../../shared/sticker-words.ts';
import { QrCode } from './QrCode.tsx';

interface PrintedStickerProps {
  sticker: Sticker;
  /** Where it goes, such as "Unit B, 100 Test Creek Dr". Emergency services ask for it. */
  address: string;
}

/** Drawn the way it comes out of the printer. The water is on it in words, because phones run out of battery. */
export function PrintedSticker({ sticker, address }: PrintedStickerProps) {
  const { url, waterShutoff, breaker, gasShutoff, emergencyPhone } = sticker;
  const more = alsoKnows(sticker);
  const facts: [string, string | null][] = [
    ['Power', breaker],
    ['Gas', gasShutoff],
    ['Call', emergencyPhone],
  ];
  return (
    <div className="sticker">
      <div>
        <p className="sticker-title">{waterShutoff === null ? 'Something broken?' : 'Stop the water'}</p>
        {waterShutoff !== null && <p className="sticker-water">{waterShutoff}</p>}
        <dl>
          {facts
            .filter(([, value]) => value !== null)
            .map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
        </dl>
      </div>
      <div className="sticker-scan">
        <QrCode text={url} label={`Code for ${address}`} />
        <p>{waterShutoff !== null && 'Something broken? '}Point your phone’s camera here.</p>
        {more && <p className="sticker-more">{more}</p>}
      </div>
      <p className="sticker-address">{address}</p>
    </div>
  );
}
