import type { ReactNode } from 'react';
import type { Outside } from '../../shared/outside.ts';
import { t } from '../../shared/translate.ts';
import { Box } from './shapes.tsx';

function Wheels({ at }: { at: number[] }) {
  return at.map((x) => (
    <g key={x}>
      <circle cx={x} cy={-7} r={8} fill="#2b2f3a" />
      <circle cx={x} cy={-7} r={3.2} fill="#a9b1c0" />
    </g>
  ));
}

/** Whoever comes to fix something. */
export function Van() {
  return (
    <g transform="translate(70 27)">
      <path d="M-42-50H8M-42-55H8M-34-55v5M-20-55v5M-6-55v5" stroke="#a9b1c0" strokeWidth={2} fill="none" />
      <path d="M-48-8v-32a6 6 0 0 1 6-6H8c7 0 11 2 14 7l9 15 10 3a6 6 0 0 1 5 6v7z" fill="#f6f3ea" />
      <path d="M9-40h2c4 0 7 1 9 5l7 12H9z" fill="#4d6a86" />
      <Box x={-48} y={-23} width={52} height={5} fill="#c5533c" />
      <Box x={-49} y={-11} width={96} height={4} rx={2} fill="#8a92a3" />
      <Wheels at={[-29, 28]} />
    </g>
  );
}

function MovingTruck() {
  return (
    <g transform="translate(58 27)">
      <Box x={-66} y={-72} width={88} height={62} rx={3} fill="#e9eef5" />
      <Box x={-66} y={-46} width={88} height={9} fill="#2f7f86" />
      <path d="M-22-72v62" stroke="#c9d2df" strokeWidth={1.5} />
      <path d="M24-9v-37h16c5 0 8 2 10 6l7 14 6 3a5 5 0 0 1 3 5v9z" fill="#2f7f86" />
      <path d="M31-40h9c3 0 5 1 6 4l5 10H31z" fill="#4d6a86" />
      <Box x={-67} y={-12} width={134} height={4} rx={2} fill="#8a92a3" />
      <Wheels at={[-46, -28, 46]} />
    </g>
  );
}

export function YardSign() {
  return (
    <g transform="translate(-88 20)">
      <Box x={-22} y={-58} width={4} height={58} fill="#f6f3ea" />
      <Box x={-22} y={-58} width={44} height={4} fill="#f6f3ea" />
      <Box x={-13} y={-50} width={36} height={28} rx={2} fill="#b5452f" />
      <g className="yard-sign" fill="#fff" textAnchor="middle">
        <text x={5} y={-39}>{t`FOR`}</text>
        <text x={5} y={-28}>{t`RENT`}</text>
      </g>
    </g>
  );
}

function Bin({ x, fill }: { x: number; fill: string }) {
  return (
    <g transform={`translate(${x} 24)`}>
      <path d="M-8-22H8L6.500 0h-13z" fill={fill} />
      <Box x={-9.5} y={-26} width={19} height={4.5} rx={2} fill={fill} />
      <Box x={-9.5} y={-22} width={19} height={1.5} fill="#000" opacity={0.22} />
      <circle cx={-6} cy={-1} r={2.6} fill="#2b2f3a" />
    </g>
  );
}

function Bins() {
  return (
    <>
      <Bin x={-52} fill="#4a7a5c" />
      <Bin x={-30} fill="#4b71a8" />
    </>
  );
}

const DRAWN: Record<Outside['kind'], () => ReactNode> = {
  visit: Van,
  sign: YardSign,
  moving: MovingTruck,
  bins: Bins,
};

/** One of each kind, and a truck takes the van's place at the curb. */
export function OutsideHouse({ outside }: { outside: Outside[] }) {
  const kinds = new Set(outside.map(({ kind }) => kind));
  if (kinds.has('moving')) kinds.delete('visit');
  return [...kinds].map((kind) => {
    const Drawn = DRAWN[kind];
    return (
      <g key={kind} className={`outside ${kind}`}>
        <Drawn />
      </g>
    );
  });
}
