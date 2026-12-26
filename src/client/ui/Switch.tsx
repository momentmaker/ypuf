import type { ReactNode } from 'react';
import type { ApiError } from '../api.ts';
import { Problem } from './Field.tsx';
import './switch.css';

interface SwitchRowProps {
  name: string;
  /** What it did last, or where it stands. */
  about: ReactNode;
  isOn: boolean;
  isBusy: boolean;
  /** Only for people who may look at it. */
  isLocked?: boolean;
  onTurn: (isOn: boolean) => void;
  error?: ApiError | null;
  /** What there is to set while it's on. */
  children?: ReactNode;
}

/** One thing that goes on by itself, and the switch for it. */
export function SwitchRow({
  name,
  about,
  isOn,
  isBusy,
  isLocked = false,
  onTurn,
  error,
  children,
}: SwitchRowProps) {
  return (
    <li className="switch-row">
      <label className="row">
        <span className="grow">
          <span className="name">{name}</span>
          <span className="soft">{about}</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-checked={isOn}
          checked={isOn}
          disabled={isBusy || isLocked}
          onChange={(event) => onTurn(event.target.checked)}
        />
      </label>
      {isOn && children}
      <Problem error={error} />
    </li>
  );
}
