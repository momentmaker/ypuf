import { type PointerEvent, useRef } from 'react';
import { MOST_NUMBERS, MOST_STROKES, PAD_RATIO, type Strokes } from '../../shared/signing.ts';
import { t } from '../../shared/translate.ts';
import './signature-pad.css';

const WIDTH = 1000;
const HEIGHT = WIDTH * PAD_RATIO;
/** Closer points than this only make the drawing bigger to send. */
const FEWEST_STEPS = 6;

export const pathOf = (stroke: readonly number[]): string =>
  Array.from({ length: Math.floor(stroke.length / 2) }, (_, i) => `${stroke[2 * i]} ${stroke[2 * i + 1]}`)
    .map((point, i) => `${i === 0 ? 'M' : 'L'}${point}`)
    .join(' ');

export function Drawn({ strokes }: { strokes: Strokes }) {
  return strokes.map((stroke, i) => <path key={i} d={pathOf(stroke)} />);
}

interface SignaturePadProps {
  strokes: Strokes;
  onDraw: (strokes: Strokes) => void;
}

/** Draws with a finger, a pen, or a mouse. */
export function SignaturePad({ strokes, onDraw }: SignaturePadProps) {
  const current = useRef<number[] | null>(null);
  const pointIn = ({ currentTarget, clientX, clientY }: PointerEvent<SVGSVGElement>): [number, number] => {
    const { left, top, width } = currentTarget.getBoundingClientRect();
    const place = (distance: number, most: number) =>
      Math.min(most, Math.max(0, Math.round((distance / width) * WIDTH)));
    return [place(clientX - left, WIDTH), place(clientY - top, HEIGHT)];
  };
  const count = strokes.reduce((sum, { length }) => sum + length, 0);
  const start = (event: PointerEvent<SVGSVGElement>) => {
    if (strokes.length >= MOST_STROKES || count >= MOST_NUMBERS) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const [x, y] = pointIn(event);
    // A tap is a dot, such as the one on an i.
    current.current = [x, y, x + 1, y + 1];
    onDraw([...strokes, current.current]);
  };
  const move = (event: PointerEvent<SVGSVGElement>) => {
    const stroke = current.current;
    if (!stroke || count >= MOST_NUMBERS - 1) return;
    const [x, y] = pointIn(event);
    const [lastX = 0, lastY = 0] = stroke.slice(-2);
    if (Math.hypot(x - lastX, y - lastY) < FEWEST_STEPS) return;
    current.current = [...stroke, x, y];
    onDraw([...strokes.slice(0, -1), current.current]);
  };
  const stop = () => {
    current.current = null;
  };
  return (
    <div className="signature-pad">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={t`Draw your signature here`}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={stop}
        onPointerCancel={stop}
      >
        <line x1="40" x2="960" y1="232" y2="232" />
        <Drawn strokes={strokes} />
      </svg>
      {strokes.length > 0 && (
        <button type="button" className="text-button" onClick={() => onDraw([])}>{t`Start over`}</button>
      )}
    </div>
  );
}
