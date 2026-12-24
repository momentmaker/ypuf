import { type MouseEvent, useRef, useState } from 'react';
import type { House } from '../../shared/house.ts';
import { colorAround } from '../photo-colors.ts';
import './house-picker.css';
import { t } from '../../shared/translate.ts';

const PARTS = ['walls', 'roof', 'door'] as const;

type Part = (typeof PARTS)[number];

const PART_NAMES: Record<Part, string> = { walls: t`Walls`, roof: t`Roof`, door: t`Door` };
const WIDTH = 720;

interface PhotoMatchProps {
  house: House;
  onChange: (part: Partial<House>) => void;
}

/** Takes the colors of a house from a photo of it. The photo is only drawn here, and never sent anywhere. */
export function PhotoMatch({ house, onChange }: PhotoMatchProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [isOpen, setOpen] = useState(false);
  const [hasFailed, setFailed] = useState(false);
  const [part, setPart] = useState<Part>('walls');
  const [matched, setMatched] = useState<Part[]>([]);

  const show = async (file: File) => {
    const address = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = address;
      await image.decode();
      const board = canvas.current;
      if (!board) return;
      board.width = WIDTH;
      board.height = Math.round((WIDTH * image.naturalHeight) / image.naturalWidth);
      board.getContext('2d')?.drawImage(image, 0, 0, board.width, board.height);
      setOpen(true);
      setFailed(false);
      setPart('walls');
      setMatched([]);
    } catch {
      setFailed(true);
    } finally {
      URL.revokeObjectURL(address);
    }
  };

  const take = (event: MouseEvent<HTMLCanvasElement>) => {
    const board = event.currentTarget;
    const context = board.getContext('2d');
    if (!context) return;
    const { left, top, width, height } = board.getBoundingClientRect();
    const spot = {
      x: Math.floor(((event.clientX - left) / width) * board.width),
      y: Math.floor(((event.clientY - top) / height) * board.height),
    };
    onChange({ [part]: colorAround(context.getImageData(0, 0, board.width, board.height), spot) });
    const now = [...matched, part];
    setMatched(now);
    setPart(PARTS.find((one) => !now.includes(one)) ?? part);
  };

  const isDone = PARTS.every((one) => matched.includes(one));
  return (
    <div className="photo-match">
      <label className="button quiet pick">
        {isOpen ? t`Use another photo` : t`Match a photo of it`}
        <input
          type="file"
          className="unseen"
          accept="image/*"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void show(file);
          }}
        />
      </label>
      <p className="hint">{t`Any picture of the front works, even a screenshot. It stays on this device, and only the colors are kept.`}</p>
      {hasFailed && (
        <p className="problem" role="alert">{t`This picture couldn’t be opened. Try a screenshot of it.`}</p>
      )}
      <div hidden={!isOpen}>
        <p className="photo-ask" role="status">
          {isDone ? t`That’s all three. Pick one to change it.` : t`Tap the ${part}.`}
        </p>
        <fieldset className="photo-parts">
          <legend className="unseen">{t`Which part the next tap is for`}</legend>
          {PARTS.map((one) => (
            <label key={one} className="choice">
              <input
                type="radio"
                className="unseen"
                name="photo-part"
                checked={part === one}
                onChange={() => setPart(one)}
              />
              <span className="dab" style={{ background: house[one] }} />
              <span>{PART_NAMES[one]}</span>
            </label>
          ))}
        </fieldset>
        <canvas ref={canvas} onClick={take} aria-label={t`The photo to take colors from`} />
      </div>
    </div>
  );
}
