import type { SkyKind } from '../../shared/weather.ts';
import { type Light, mix } from './sky.ts';
import './weather.css';

const CLOUDS: [left: number, top: number, width: number][] = [
  [58, 8, 300],
  [80, 26, 230],
  [38, 44, 260],
  [6, 56, 200],
];

function Cloud({ fill }: { fill: string }) {
  return (
    <svg viewBox="0 0 300 100" aria-hidden="true">
      <path
        d="M46 96a34 34 0 0 1-3-68 44 44 0 0 1 78-14 50 50 0 0 1 86 10 36 36 0 0 1 52 30 22 22 0 0 1-6 42z"
        fill={fill}
      />
    </svg>
  );
}

/** Clouds behind the houses, and whatever falls out of them. */
export function Weather({ kind, light, isStrip }: { kind: SkyKind; light: Light; isStrip: boolean }) {
  if (kind === 'clear') return null;
  const [, high = '#b3bcc6'] = light.sky;
  const fill = mix(high, light.night > 0.5 ? '#5a6684' : '#ffffff', 0.36);
  const falls = { rain: 'rain', storm: 'rain', snow: 'snow', clouds: null, fog: null }[kind];
  return (
    <div className={`weather ${kind}`} aria-hidden="true">
      {kind !== 'fog' &&
        CLOUDS.slice(0, isStrip ? 2 : CLOUDS.length).map(([left, top, width], i) => (
          <div
            key={left}
            className="cloud"
            style={{ left: `${left}%`, top: `${top}%`, width, animationDelay: `${-i * 17}s` }}
          >
            <Cloud fill={fill} />
          </div>
        ))}
      {kind === 'fog' && <div className="fog-bank" style={{ color: fill }} />}
      {falls && (
        <>
          <div className={`${falls} far`} />
          <div className={falls} />
        </>
      )}
    </div>
  );
}
