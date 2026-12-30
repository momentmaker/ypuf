import type { ReactNode } from 'react';
import { t } from '../../shared/translate.ts';
import './thing.css';
import type { PageThing, ThingName } from './thing-names.ts';
import { WORK_THINGS } from './work-things.tsx';

/** The same thing means the same everywhere, so somebody learns it once. On a grid of 64 units, on the ground at y = 64. */
const PAGE_THINGS: Record<PageThing, ReactNode> = {
  door: (
    <>
      <rect x={14} y={6} width={36} height={58} fill="#cdbf9f" />
      <rect x={18} y={11} width={28} height={53} fill="#2f7f86" />
      <rect x={23} y={17} width={18} height={15} fill="#fff" opacity={0.22} />
      <rect x={23} y={37} width={18} height={20} fill="#fff" opacity={0.12} />
      <circle cx={41} cy={40} r={2.2} fill="#e9c97a" />
      <rect x={10} y={61} width={44} height={3} fill="#a99b7e" />
    </>
  ),
  bank: (
    <>
      <path d="M6 26 32 8l26 18z" fill="#8a92a3" />
      <rect x={8} y={26} width={48} height={5} fill="#aeb6c6" />
      <rect x={12} y={31} width={7} height={25} fill="#c3cad8" />
      <rect x={23} y={31} width={7} height={25} fill="#c3cad8" />
      <rect x={34} y={31} width={7} height={25} fill="#c3cad8" />
      <rect x={45} y={31} width={7} height={25} fill="#c3cad8" />
      <rect x={6} y={56} width={52} height={8} fill="#8a92a3" />
      <circle cx={32} cy={20} r={3.4} fill="#4d6a86" />
    </>
  ),
  envelope: (
    <>
      <rect x={13} y={4} width={38} height={40} fill="#f6f8fb" stroke="#aeb9cc" strokeWidth={1.5} />
      <path d="M20 13h15M20 20h24" stroke="#6c7a96" strokeWidth={3} strokeLinecap="round" />
      <rect x={4} y={26} width={56} height={38} rx={2} fill="#c3cad8" />
      <path d="M4 28l28 20 28-20v-2H4z" fill="#dfe5ee" />
      <path d="M4 27l28 21 28-21" fill="none" stroke="#8492ac" strokeWidth={2} strokeLinejoin="round" />
      <rect x={45} y={51} width={10} height={8} fill="#c5533c" />
    </>
  ),
  house: (
    <>
      <rect x={42} y={10} width={8} height={18} fill="#8a92a3" />
      <rect x={10} y={30} width={44} height={34} fill="#d9c7a5" />
      <path d="M3 33 32 7l29 26-4 4-25-22L7 37z" fill="#3f5c4b" />
      <path d="M12 32 32 15l20 17z" fill="#d9c7a5" />
      <rect x={27} y={42} width={12} height={22} fill="#c5533c" />
      <path d="M15 40h8v9h-8zM43 40h8v9h-8z" fill="#4d6a86" />
    </>
  ),
  snowflake: (
    <path
      d="M32 8v52M9.500 21l45 26M54.500 21l-45 26M25 12l7 7 7-7M25 56l7-7 7 7M9 30l9-3-2-9M55 38l-9 3 2 9M55 30l-9-3 2-9M9 38l9 3-2 9"
      fill="none"
      stroke="#4f9fce"
      strokeWidth={4}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  mailbox: (
    <>
      <rect x={27} y={36} width={7} height={28} fill="#8a7a68" />
      <path d="M10 38V22a12 12 0 0 1 12-12h32v28z" fill="#aeb9cc" />
      <path d="M10 38V22a12 12 0 0 1 24 0v16z" fill="#8492ac" />
      <rect x={44} y={0} width={4} height={22} fill="#e4573d" />
      <rect x={44} y={0} width={14} height={9} fill="#e4573d" />
    </>
  ),
  receipt: (
    <>
      <path d="M14 4h36v60l-6-5-6 5-6-5-6 5-6-5-6 5z" fill="#dfe5ee" />
      <path
        d="M21 16h22M21 25h22M21 34h13"
        fill="none"
        stroke="#6c7a96"
        strokeWidth={3}
        strokeLinecap="round"
      />
      <rect x={37} y={41} width={8} height={5} fill="#c5533c" />
    </>
  ),
  jar: (
    <>
      <path d="M17 20h30c6 6 7 12 7 20 0 15-6 24-22 24S10 55 10 40c0-8 1-14 7-20z" fill="#bcd3dc" />
      <path d="M12 44c6-4 12 3 20 0s14-2 20 0c-1 12-7 20-20 20S12 56 12 44z" fill="#7f9d6d" />
      <rect x={16} y={10} width={32} height={10} fill="#b98f69" rx={2} />
      <path
        d="M18 26c-3 5-4 10-3 16"
        fill="none"
        stroke="#fff"
        strokeWidth={3}
        strokeLinecap="round"
        opacity={0.7}
      />
    </>
  ),
  courthouse: (
    <>
      <path d="M22 22c0-18 20-18 20 0z" fill="#7fa396" />
      <rect x={31} y={0} width={2} height={9} fill="#6f7a8c" />
      <path d="M33 0h9l-2 2.500 2 2.500h-9z" fill="#c5533c" />
      <path d="M4 32 32 18l28 14z" fill="#cdb98f" />
      <rect x={6} y={32} width={52} height={4} fill="#b7a684" />
      <rect x={9} y={36} width={6} height={22} fill="#d5c6a3" />
      <rect x={19} y={36} width={6} height={22} fill="#d5c6a3" />
      <rect x={39} y={36} width={6} height={22} fill="#d5c6a3" />
      <rect x={49} y={36} width={6} height={22} fill="#d5c6a3" />
      <rect x={28} y={41} width={8} height={17} fill="#7b5a41" />
      <rect x={4} y={58} width={56} height={6} fill="#b7a684" />
    </>
  ),
  calculator: (
    <>
      <rect x={12} y={4} width={40} height={60} fill="#33415f" rx={4} />
      <rect x={18} y={10} width={28} height={12} fill="#b9d8c4" />
      <rect x={18} y={28} width={8} height={7} fill="#aeb9cc" rx={1.5} />
      <rect x={28} y={28} width={8} height={7} fill="#aeb9cc" rx={1.5} />
      <rect x={38} y={28} width={8} height={7} fill="#aeb9cc" rx={1.5} />
      <rect x={18} y={39} width={8} height={7} fill="#aeb9cc" rx={1.5} />
      <rect x={28} y={39} width={8} height={7} fill="#aeb9cc" rx={1.5} />
      <rect x={38} y={39} width={8} height={7} fill="#aeb9cc" rx={1.5} />
      <rect x={18} y={50} width={8} height={7} fill="#aeb9cc" rx={1.5} />
      <rect x={28} y={50} width={8} height={7} fill="#aeb9cc" rx={1.5} />
      <rect x={38} y={50} width={8} height={7} fill="#c5533c" rx={1.5} />
    </>
  ),
  bars: (
    <>
      <rect x={8} y={40} width={12} height={24} fill="#7f9d6d" />
      <rect x={26} y={20} width={12} height={44} fill="#4b71a8" />
      <rect x={44} y={30} width={12} height={34} fill="#c5533c" />
    </>
  ),
  toolbox: (
    <>
      <path d="M22 38 15 12" fill="none" stroke="#a57f5c" strokeWidth={5} strokeLinecap="round" />
      <path d="M4 10 24 3l3 9L7 19z" fill="#6f7a8c" />
      <path d="M42 38l7-22" fill="none" stroke="#8a92a3" strokeWidth={5.5} strokeLinecap="round" />
      <path d="M44 12a9 9 0 1 1 13 4l-4-7-5-1z" fill="#8a92a3" />
      <rect x={6} y={34} width={52} height={30} fill="#c5533c" rx={3} />
      <rect x={4} y={31} width={56} height={8} fill="#9f3f2c" rx={2} />
      <rect x={27} y={40} width={10} height={8} fill="#e9c97a" rx={1.5} />
    </>
  ),
  sign: (
    <>
      <rect x={12} y={4} width={5} height={60} fill="#a9b1c0" />
      <rect x={8} y={9} width={48} height={5} fill="#a9b1c0" />
      <rect x={22} y={18} width={34} height={27} fill="#b5452f" rx={2} />
      <g className="thing-sign" fill="#fff" textAnchor="middle">
        <text x={39} y={30}>{t`FOR`}</text>
        <text x={39} y={41}>{t`RENT`}</text>
      </g>
    </>
  ),
  papers: (
    <>
      <path d="M12 6h30l8 8v50H12z" fill="#dfe5ee" />
      <path d="M42 6v8h8z" fill="#aeb9cc" />
      <path
        d="M20 21h20M20 30h22M20 39h14"
        fill="none"
        stroke="#8492ac"
        strokeWidth={3}
        strokeLinecap="round"
      />
      <path
        d="M20 53c4-7 6 4 10-1s5 2 8 0"
        fill="none"
        stroke="#1f4a86"
        strokeWidth={2.4}
        strokeLinecap="round"
      />
      <path d="M43 50 58 27" fill="none" stroke="#33415f" strokeWidth={5} strokeLinecap="round" />
      <path d="M39.500 57l1.500-7 5 3.500z" fill="#e9c97a" />
    </>
  ),
  photo: (
    <>
      <rect x={4} y={14} width={56} height={50} fill="#b98f69" rx={2} />
      <rect x={10} y={20} width={44} height={38} fill="#a9cfe6" />
      <circle cx={44} cy={29} r={4.5} fill="#fff3cf" />
      <path d="M10 58V46l12-10 11 11 7-6 14 12v5z" fill="#7f9d6d" />
      <path d="M20 58V46l8-7 8 7v12z" fill="#d9c7a5" />
      <rect x={26} y={49} width={5} height={9} fill="#c5533c" />
    </>
  ),
  week: (
    <>
      <rect x={8} y={12} width={48} height={52} fill="#dfe5ee" rx={4} />
      <path d="M8 26V16a4 4 0 0 1 4-4h40a4 4 0 0 1 4 4v10z" fill="#c5533c" />
      <path d="M20 6v11M44 6v11" fill="none" stroke="#6f7a8c" strokeWidth={4} strokeLinecap="round" />
      <rect x={16} y={34} width={8} height={8} fill="#aeb9cc" rx={1.5} />
      <rect x={16} y={47} width={8} height={8} fill="#aeb9cc" rx={1.5} />
      <rect x={28} y={34} width={8} height={8} fill="#aeb9cc" rx={1.5} />
      <rect x={28} y={47} width={8} height={8} fill="#4b71a8" rx={1.5} />
      <rect x={40} y={34} width={8} height={8} fill="#4b71a8" rx={1.5} />
      <rect x={40} y={47} width={8} height={8} fill="#aeb9cc" rx={1.5} />
    </>
  ),
  signpost: (
    <>
      <rect x={29} y={4} width={6} height={60} fill="#8a7a68" />
      <path d="M10 10h38l9 8-9 8H10z" fill="#2f7f86" />
      <path d="M54 32H18l-9 8 9 8h36z" fill="#d9c7a5" />
      <path d="M18 18h22M24 40h22" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" />
      <path d="M20 64c3-7 21-7 24 0z" fill="#7f9d6d" />
    </>
  ),
  street: (
    <>
      <rect x={5} y={12} width={54} height={52} fill="#33415f" rx={3} />
      <circle cx={45} cy={25} r={6} fill="#fdf3dc" />
      <circle cx={48} cy={23} r={5} fill="#33415f" />
      <circle cx={17} cy={21} r={1.4} fill="#fff" />
      <circle cx={29} cy={27} r={1.2} fill="#fff" />
      <path d="M5 64V50h8l7-9 7 9h5v-6h10v6h4l6-6 7 6v14z" fill="#7b8fbd" />
    </>
  ),
  lightSwitch: (
    <>
      <rect x={14} y={4} width={36} height={60} fill="#d3dae6" rx={5} />
      <rect x={23} y={16} width={18} height={36} fill="#8492ac" rx={3} />
      <rect x={25} y={18} width={14} height={17} fill="#f6f8fb" rx={2} />
      <circle cx={32} cy={10} r={1.8} fill="#8492ac" />
      <circle cx={32} cy={58} r={1.8} fill="#8492ac" />
    </>
  ),
  checklist: (
    <>
      <rect x={8} y={8} width={48} height={56} fill="#a57f5c" rx={3} />
      <rect x={13} y={14} width={38} height={45} fill="#eef1f6" />
      <rect x={23} y={3} width={18} height={10} fill="#6f7a8c" rx={2} />
      <path d="M18 22l3 3 5-6" fill="none" stroke="#4a7a5c" strokeWidth={2.8} strokeLinecap="round" />
      <path d="M31 22h14" fill="none" stroke="#8492ac" strokeWidth={3} strokeLinecap="round" />
      <path d="M18 34l3 3 5-6" fill="none" stroke="#4a7a5c" strokeWidth={2.8} strokeLinecap="round" />
      <path d="M31 34h14" fill="none" stroke="#8492ac" strokeWidth={3} strokeLinecap="round" />
      <path d="M18 46l3 3 5-6" fill="none" stroke="#4a7a5c" strokeWidth={2.8} strokeLinecap="round" />
      <path d="M31 46h14" fill="none" stroke="#8492ac" strokeWidth={3} strokeLinecap="round" />
    </>
  ),
  keys: (
    <>
      <circle cx={22} cy={20} r={14} fill="#a9b1c0" />
      <circle cx={22} cy={20} r={5.5} fill="var(--page)" />
      <path d="M20 34h7v24l-4 6-5-5 3-3-3-3 3-3-3-4z" fill="#a9b1c0" />
      <path d="M34 30l5-4 17 25-1 6-6-1-1-4-4 0-1-4-4-1z" fill="#8492ac" />
    </>
  ),
  phone: (
    <>
      <rect x={17} y={2} width={30} height={62} fill="#33415f" rx={5} />
      <rect x={20} y={9} width={24} height={46} fill="#cfe0ee" />
      <path d="M25 16h14v28l-3.500-3-3.500 3-3.500-3-3.500 3z" fill="#fff" />
      <path d="M28 23h8M28 29h8" fill="none" stroke="#6c7a96" strokeWidth={2} strokeLinecap="round" />
    </>
  ),
};

const THINGS: Record<ThingName, ReactNode> = { ...PAGE_THINGS, ...WORK_THINGS };

/** One thing from the street, drawn in daylight. Its name always stands beside it, so it's silent for screen readers. */
export function Thing({ name, size = 64 }: { name: ThingName; size?: number }) {
  return (
    <svg className="thing" viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      {THINGS[name]}
    </svg>
  );
}
