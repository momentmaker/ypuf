import { Van } from '../street/outside.tsx';
import './road.css';

const [START, DOOR] = [30, 146];

/** How far whoever fixes it has come, from 0 to 1. Null leaves the road empty. The words beside it say who and when. */
export function Road({ way }: { way: number | null }) {
  return (
    <svg className="road" viewBox="0 0 230 50" aria-hidden="true">
      <path
        className="road-line"
        d="M4 47H226"
        strokeDasharray={way === null ? '1 10' : undefined}
        strokeWidth={4}
        strokeLinecap="round"
      />
      <path d="M184 45V24l20-15 20 15v21z" fill="#b98f69" />
      <path d="M179 25 204 5l25 20-3 4-22-17-22 17z" fill="#5d6d92" />
      <rect x={199} y={29} width={10} height={16} fill="#2f7f86" />
      {way !== null && (
        <g className="road-van" style={{ translate: `${START + (DOOR - START) * way}px 0` }}>
          <g transform="translate(-43 28) scale(.62)">
            <Van />
          </g>
        </g>
      )}
    </svg>
  );
}
