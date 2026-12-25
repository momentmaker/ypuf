import { dayOf } from '../../shared/format.ts';
import {
  type FilledBox,
  inEnglish,
  initialsOf,
  type Mark,
  PAGE_PARTS,
  type Place,
} from '../../shared/own-papers.ts';
import { fit, LINE, type Measured, MOST_SIGNATURE, PADDING, placeStrokes } from '../../shared/papers/fit.ts';
import { HOME_TIME_ZONE } from '../../shared/report.ts';
import type { SignedLine } from '../../shared/signing.ts';
import './pdf-pages.css';

interface PageSize {
  width: number;
  height: number;
}

const MEASURED_AT = 100;

/** The browser's own ruler, with the font that the PDF gets, too. */
function rulerFor(font: string): Measured {
  const ruler = document.createElement('canvas').getContext('2d');
  return {
    widthOfTextAtSize(words, size) {
      if (!ruler) return words.length * size * 0.5;
      ruler.font = `400 ${MEASURED_AT}px ${font}`;
      return (ruler.measureText(words).width / MEASURED_AT) * size;
    },
  };
}

const BODY = rulerFor('"Hanken Grotesk Variable", sans-serif');
const HAND = rulerFor('Marcellus, serif');

/** In points, the way the PDF counts. */
const inPoints = ({ x, y, w, h }: Place, page: PageSize) => ({
  left: (x / PAGE_PARTS) * page.width,
  top: (y / PAGE_PARTS) * page.height,
  width: (w / PAGE_PARTS) * page.width,
  height: (h / PAGE_PARTS) * page.height,
});

/** Whether some of the words would be missing, because their box is too small for them. */
export function isTooLong(box: FilledBox, page: PageSize): boolean {
  const { width, height } = inPoints(box, page);
  return !box.isTick && fit(box.text, BODY, { width, height }).isCut;
}

interface InkProps {
  index: number;
  page: PageSize;
  filled?: readonly FilledBox[];
  marks?: readonly Mark[];
  signers?: readonly SignedLine[];
}

/** What the PDF will have on this page: answers, and what each of them put there by signing. */
export function PdfInk({ index, page, filled = [], marks = [], signers = [] }: InkProps) {
  const signed = marks.flatMap((mark) => {
    const signer = signers.find(({ name, role }) => name === mark.name && role === mark.role);
    return mark.page === index && signer?.signedAt ? [{ mark, signer, signedAt: signer.signedAt }] : [];
  });
  return (
    <svg className="pdf-ink" viewBox={`0 0 ${page.width} ${page.height}`} aria-hidden>
      {filled
        .filter((box) => box.page === index)
        .map((box, i) =>
          box.isTick ? (
            <Tick key={i} place={box} page={page} />
          ) : (
            <Written key={i} place={box} page={page} text={box.text} />
          ),
        )}
      {signed.map(({ mark, signer, signedAt }, i) => {
        const name = signer.typedName ?? signer.name;
        if (mark.kind === 'signed_on') {
          return (
            <Written key={i} place={mark} page={page} text={inEnglish(dayOf(signedAt, HOME_TIME_ZONE))} />
          );
        }
        if (mark.kind === 'initials')
          return <Written key={i} place={mark} page={page} text={initialsOf(name)} isHand />;
        if (signer.strokes) return <DrawnIn key={i} place={mark} page={page} strokes={signer.strokes} />;
        return <Written key={i} place={mark} page={page} text={name} isHand most={MOST_SIGNATURE} />;
      })}
    </svg>
  );
}

interface WrittenProps {
  place: Place;
  page: PageSize;
  text: string;
  isHand?: boolean;
  most?: number;
}

function Written({ place, page, text, isHand = false, most }: WrittenProps) {
  const { left, top, width, height } = inPoints(place, page);
  const { size, lines } = fit(text, isHand ? HAND : BODY, { width, height, ...(most && { most }) });
  return (
    <text className={isHand ? 'pdf-hand' : ''} fontSize={size}>
      {lines.map((line, i) => (
        <tspan key={i} x={left + PADDING} y={top + height - PADDING - (lines.length - 1 - i) * size * LINE}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

function Tick({ place, page }: { place: Place; page: PageSize }) {
  const { left, top, width, height } = inPoints(place, page);
  const size = Math.min(width, height) * 1.15;
  return (
    <text
      x={left + width / 2}
      y={top + height / 2 + size * 0.35}
      fontSize={size}
      fontWeight={700}
      textAnchor="middle"
    >
      X
    </text>
  );
}

function DrawnIn({ place, page, strokes }: { place: Place; page: PageSize; strokes: number[][] }) {
  const { left, top, ...size } = inPoints(place, page);
  return placeStrokes(strokes, size).map((stroke, i) => (
    <path key={i} d={stroke.map(([x, y], j) => `${j === 0 ? 'M' : 'L'}${left + x} ${top + y}`).join(' ')} />
  ));
}
