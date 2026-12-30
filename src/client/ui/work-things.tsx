import type { ReactNode } from 'react';
import type { WorkThing } from './thing-names.ts';

/** What breaks, who fixes it, and what money goes to. Drawn like the others in `Thing`. */
export const WORK_THINGS: Record<WorkThing, ReactNode> = {
  sink: (
    <>
      <path d="M32 34V14h14v8" fill="none" stroke="#8a92a3" strokeWidth={5} />
      <rect x={2} y={34} width={60} height={7} fill="#8a92a3" />
      <rect x={6} y={41} width={52} height={23} fill="#7fa396" />
      <rect x={22} y={41} width={20} height={23} fill="#33415f" />
      <path d="M46 26c4 5 4 9 0 9s-4-4 0-9z" fill="#4fa8d8" />
      <rect x={26} y={52} width={12} height={12} fill="#d9573f" />
    </>
  ),
  toilet: (
    <>
      <rect x={10} y={8} width={20} height={26} fill="#dfe5ee" rx={2} />
      <rect x={8} y={5} width={24} height={6} fill="#c3cad8" rx={2} />
      <rect x={26} y={15} width={6} height={3} fill="#8a92a3" rx={1.5} />
      <path d="M12 34h42c0 12-7 18-16 20v10H18V52c-4-4-6-10-6-18z" fill="#dfe5ee" />
      <rect x={10} y={31} width={46} height={6} fill="#aeb9cc" rx={3} />
      <rect x={15} y={60} width={26} height={4} fill="#c3cad8" />
    </>
  ),
  pipe: (
    <>
      <path d="M0 18h34a10 10 0 0 1 10 10v36" fill="none" stroke="#8a92a3" strokeWidth={13} />
      <rect x={10} y={8} width={7} height={20} fill="#6f7a8c" rx={1.5} />
      <rect x={34} y={42} width={20} height={7} fill="#6f7a8c" rx={1.5} />
      <path d="M20 34c5 7 5 12 0 12s-5-5 0-12z" fill="#4fa8d8" />
      <path d="M20 52c4 5 4 9 0 9s-4-4 0-9z" fill="#4fa8d8" opacity={0.7} />
    </>
  ),
  tank: (
    <>
      <path d="M25 8V0M39 8V0" stroke="#b7795a" strokeWidth={4} />
      <rect x={18} y={6} width={28} height={52} fill="#aeb9cc" rx={7} />
      <rect x={18} y={20} width={28} height={4} fill="#8492ac" />
      <rect x={27} y={42} width={10} height={9} fill="#c5533c" rx={1.5} />
      <rect x={21} y={58} width={5} height={6} fill="#6f7a8c" />
      <rect x={38} y={58} width={5} height={6} fill="#6f7a8c" />
    </>
  ),
  ac: (
    <>
      <rect x={6} y={18} width={52} height={40} fill="#c3cad8" rx={4} />
      <circle cx={26} cy={38} r={14} fill="#8492ac" />
      <path
        d="M26 27v22M16.500 32.500l19 11M35.500 32.500l-19 11"
        stroke="#c3cad8"
        strokeWidth={3.5}
        strokeLinecap="round"
      />
      <path d="M46 29h7M46 36h7M46 43h7" stroke="#8492ac" strokeWidth={3} strokeLinecap="round" />
      <rect x={10} y={58} width={44} height={6} fill="#6f7a8c" />
    </>
  ),
  bulb: (
    <>
      <path d="M32 3a20 20 0 0 1 11 37c-2 2-3 4-3 8H24c0-4-1-6-3-8A20 20 0 0 1 32 3z" fill="#bcd3e6" />
      <path d="M26 26l6 6 6-6M32 32v15" fill="none" stroke="#6f7a8c" strokeWidth={2.4} />
      <rect x={24} y={49} width={16} height={6} fill="#8492ac" rx={2} />
      <rect x={26} y={57} width={12} height={5} fill="#8492ac" rx={2} />
    </>
  ),
  fridge: (
    <>
      <rect x={14} y={2} width={36} height={59} fill="#c3cad8" rx={4} />
      <path d="M14 23h36" stroke="#8492ac" strokeWidth={3} />
      <path d="M21 11v7M21 29v12" stroke="#6f7a8c" strokeWidth={3.5} strokeLinecap="round" />
      <rect x={34} y={29} width={9} height={11} fill="#f6f8fb" transform="rotate(5 38 34)" />
      <circle cx={38.5} cy={30} r={1.8} fill="#c5533c" />
      <rect x={18} y={61} width={6} height={3} fill="#6f7a8c" />
      <rect x={40} y={61} width={6} height={3} fill="#6f7a8c" />
    </>
  ),
  padlock: (
    <>
      <path d="M20 32V20a12 12 0 0 1 24 0v12" fill="none" stroke="#8a92a3" strokeWidth={7} />
      <rect x={11} y={29} width={42} height={35} fill="#b7832a" rx={5} />
      <circle cx={32} cy={43} r={5} fill="#5d4518" />
      <path d="M32 44v11" stroke="#5d4518" strokeWidth={4.5} strokeLinecap="round" />
    </>
  ),
  garage: (
    <>
      <path d="M2 28 32 8l30 20v36H2z" fill="#d9c7a5" />
      <path d="M0 29 32 7l32 22-3 4-29-20L3 33z" fill="#6f7a8c" />
      <rect x={10} y={34} width={44} height={30} fill="#eef1f6" />
      <path d="M10 44h44M10 54h44" stroke="#aeb9cc" strokeWidth={2.5} />
    </>
  ),
  window: (
    <>
      <rect x={8} y={4} width={48} height={54} fill="#f1ede3" />
      <rect x={13} y={9} width={38} height={44} fill="#8fb4d2" />
      <path d="M13 31h38M32 9v44" stroke="#f1ede3" strokeWidth={4} />
      <path d="M17 25l9-12M37 48l10-13" stroke="#fff" strokeWidth={2.5} opacity={0.6} />
      <rect x={4} y={58} width={56} height={6} fill="#c9bfa9" />
    </>
  ),
  paint: (
    <>
      <path d="M12 30a20 18 0 0 1 40 0" fill="none" stroke="#8a92a3" strokeWidth={3} />
      <rect x={11} y={28} width={42} height={36} fill="#aeb9cc" rx={2} />
      <ellipse cx={32} cy={28} rx={21} ry={6} fill="#2f7f86" />
      <path
        d="M17 31c2 0 3 2 3 6v9a4 4 0 0 0 8 0v-6c0-5 6-5 6 0v3a3.500 3.500 0 0 0 7 0V32z"
        fill="#2f7f86"
      />
    </>
  ),
  boards: (
    <>
      <rect x={6} y={54} width={52} height={10} fill="#b98f69" rx={1} />
      <rect x={10} y={43} width={50} height={9} fill="#a57f5c" rx={1} />
      <rect x={4} y={32} width={50} height={9} fill="#c9a57c" rx={1} />
      <path d="M22 28 44 6" stroke="#8a7a68" strokeWidth={5} strokeLinecap="round" />
      <path d="M37 1l14 12-5 5L33 6z" fill="#6f7a8c" />
    </>
  ),
  fence: (
    <>
      <path
        d="M5 64V25l5-7 5 7v39zM20 64V25l5-7 5 7v39zM35 64V25l5-7 5 7v39zM50 64V25l5-7 5 7v39z"
        fill="#c3cad8"
      />
      <path d="M1 36h62M1 51h62" stroke="#9aa5b8" strokeWidth={5} />
    </>
  ),
  tree: (
    <>
      <path d="M28 64V38l-8-9 3-3 7 7 1-11h4l1 14 8-7 3 3-9 9v23z" fill="#8a6a4c" />
      <circle cx={20} cy={24} r={14} fill="#6f9160" />
      <circle cx={44} cy={25} r={14} fill="#6f9160" />
      <circle cx={32} cy={15} r={15} fill="#7f9d6d" />
    </>
  ),
  bug: (
    <>
      <path
        d="M19 34 8 28M18 43H6M20 52 9 60M45 34l11-6M46 43h12M44 52l11 8M28 15l-5-8M36 15l5-8"
        fill="none"
        stroke="#8a5a45"
        strokeWidth={3}
        strokeLinecap="round"
      />
      <ellipse cx={32} cy={43} rx={13} ry={17} fill="#8a5a45" />
      <circle cx={32} cy={22} r={8} fill="#6f4433" />
      <path d="M32 29v29" stroke="#6f4433" strokeWidth={2} />
    </>
  ),
  broom: (
    <>
      <path d="M46 2 30 36" stroke="#a57f5c" strokeWidth={5} strokeLinecap="round" />
      <path d="M22 32l16 8-3 7-17-9z" fill="#c5533c" />
      <path d="M17 38l19 9c0 7-1 12-3 17H8c1-10 4-19 9-26z" fill="#d3b26a" />
      <path d="M18 48l-3 16M25 51l-2 13M31 54l-1 10" stroke="#b08f47" strokeWidth={2} />
    </>
  ),
  bag: (
    <>
      <path d="M22 20v-6a10 10 0 0 1 20 0v6" fill="none" stroke="#8a6a4c" strokeWidth={3.5} />
      <path d="M10 18h44l4 46H6z" fill="#c9a57c" />
      <path d="M10 18h44l1 9H9z" fill="#b98f69" />
    </>
  ),
  umbrella: (
    <>
      <path d="M32 24v31c0 9 12 9 12 0" fill="none" stroke="#8a7a68" strokeWidth={4} strokeLinecap="round" />
      <path
        d="M5 33C5 1 59 1 59 33c-4-5-9-5-13.500 0-4.500-5-9-5-13.500 0-4.500-5-9-5-13.500 0C14 28 9 28 5 33z"
        fill="#4b71a8"
      />
      <path d="M32 4v5" stroke="#8a7a68" strokeWidth={4} strokeLinecap="round" />
    </>
  ),
  car: (
    <>
      <path d="M4 56V42c0-4 3-6 7-7l5-13c1-3 3-4 6-4h21c3 0 5 1 6 4l5 13c4 1 6 3 6 7v14z" fill="#2f7f86" />
      <path d="M17 35l4-11h9v11zM34 24h9l4 11H34z" fill="#cfe0ee" />
      <circle cx={17} cy={56} r={8} fill="#33415f" />
      <circle cx={47} cy={56} r={8} fill="#33415f" />
      <circle cx={17} cy={56} r={3} fill="#c3cad8" />
      <circle cx={47} cy={56} r={3} fill="#c3cad8" />
    </>
  ),
  paw: (
    <>
      <ellipse cx={32} cy={47} rx={15} ry={13} fill="#a57f5c" />
      <ellipse cx={11} cy={32} rx={6.5} ry={8.5} fill="#a57f5c" />
      <ellipse cx={24} cy={19} rx={6.5} ry={9.5} fill="#a57f5c" />
      <ellipse cx={40} cy={19} rx={6.5} ry={9.5} fill="#a57f5c" />
      <ellipse cx={53} cy={32} rx={6.5} ry={8.5} fill="#a57f5c" />
    </>
  ),
  boxes: (
    <>
      <rect x={10} y={12} width={26} height={22} fill="#b98f69" />
      <rect x={10} y={12} width={26} height={5} fill="#a57f5c" />
      <rect x={4} y={34} width={32} height={30} fill="#c9a57c" />
      <rect x={17} y={34} width={6} height={30} fill="#dcc3a0" />
      <rect x={38} y={42} width={23} height={22} fill="#b98f69" />
      <rect x={38} y={42} width={23} height={5} fill="#a57f5c" />
    </>
  ),
  clock: (
    <>
      <circle cx={32} cy={36} r={26} fill="#8492ac" />
      <circle cx={32} cy={36} r={20.5} fill="#eef1f6" />
      <path d="M32 36V22M32 36l9 6" fill="none" stroke="#c5533c" strokeWidth={4} strokeLinecap="round" />
    </>
  ),
  person: (
    <>
      <circle cx={32} cy={19} r={13} fill="#46598a" />
      <path d="M8 64c0-17 10-27 24-27s24 10 24 27z" fill="#46598a" />
    </>
  ),
};
