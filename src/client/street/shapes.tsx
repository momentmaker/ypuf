import type { ReactNode, SVGProps } from 'react';

export type Point = [x: number, y: number];

export interface Pane {
  x: number;
  y: number;
  width: number;
  height: number;
  columns?: number;
  rows?: number;
  sill?: 'plant' | 'lamp';
}

/** One building in daylight colors. The ground is y = 0 and the middle of the lot is x = 0. */
export interface Drawing {
  trim: string;
  behind: ReactNode;
  panes: Pane[];
  inFront?: ReactNode;
  /** Where light from the windows falls on the ground. */
  pools: [x: number, width: number][];
  /** Where December lights hang. */
  eaves: Point[];
}

type BoxProps = Omit<SVGProps<SVGRectElement>, 'ref'>;

export function Box(props: BoxProps) {
  return <rect {...props} />;
}

export function Shape({ points, ...rest }: { points: Point[] } & Omit<SVGProps<SVGPathElement>, 'points'>) {
  return <path d={`M${points.map((point) => point.join(' ')).join('L')}z`} {...rest} />;
}

const range = (length: number) => Array.from({ length }, (_, i) => i);

function Bars({ x, y, width, height, columns = 2, rows = 2, fill }: Pane & { fill: string }) {
  return (
    <g fill={fill}>
      {range(columns - 1).map((i) => (
        <rect key={`c${i}`} x={x + (width * (i + 1)) / columns - 1} y={y} width={2} height={height} />
      ))}
      {range(rows - 1).map((i) => (
        <rect key={`r${i}`} x={x} y={y + (height * (i + 1)) / rows - 1} width={width} height={2} />
      ))}
    </g>
  );
}

export function PaneByDay({ pane, trim }: { pane: Pane; trim: string }) {
  const { x, y, width, height } = pane;
  return (
    <>
      <rect x={x - 3} y={y - 3} width={width + 6} height={height + 6} fill={trim} />
      <rect x={x} y={y} width={width} height={height} fill="#4d6a86" />
      <Shape
        points={[
          [x, y],
          [x + width * 0.55, y],
          [x + width * 0.2, y + height],
          [x, y + height],
        ]}
        fill="#fff"
        opacity={0.13}
      />
      <Bars {...pane} fill={trim} />
    </>
  );
}

const SECONDS_BETWEEN_WINDOWS = 0.18;
const LONGEST_WAIT = 0.9;

export function PaneLit({ pane, order }: { pane: Pane; order: number }) {
  const { x, y, width, height, sill } = pane;
  const wait = { transitionDelay: `${Math.min(order * SECONDS_BETWEEN_WINDOWS, LONGEST_WAIT)}s` };
  return (
    <>
      <ellipse
        className="halo"
        style={wait}
        cx={x + width / 2}
        cy={y + height / 2}
        rx={width / 2 + 30}
        ry={height / 2 + 28}
        fill="url(#window-glow)"
      />
      <g className="lit" style={wait}>
        <rect x={x} y={y} width={width} height={height} fill="url(#lamplight)" />
        {sill === 'plant' && (
          <path
            d={`M${x + width - 15} ${y + height}v-7h8v7zM${x + width - 11} ${y + height - 7}c-7-3-8-9-6-13 4 2 6 6 6 10 0-6 3-10 7-11 1 6-2 11-7 14z`}
            fill="#8f5a1f"
          />
        )}
        {sill === 'lamp' && <path d={`M${x + 9} ${y + height}v-9h-6l3-9h9l3 9h-6v9z`} fill="#c07b22" />}
        <Bars {...pane} fill="#8d5c25" />
      </g>
    </>
  );
}

export function Siding({
  x,
  y,
  width,
  height,
  step,
}: Record<'x' | 'y' | 'width' | 'height' | 'step', number>) {
  return (
    <g fill="#000" opacity={0.09}>
      {range(Math.ceil(height / step) - 1).map((i) => (
        <rect key={i} x={x} y={y + (i + 1) * step} width={width} height={1} />
      ))}
    </g>
  );
}

export function Door({ x, height, color, trim }: { x: number; height: number; color: string; trim: string }) {
  return (
    <>
      <rect x={x - 3} y={-height - 3} width={30} height={height + 3} fill={trim} />
      <rect x={x} y={-height} width={24} height={height} fill={color} />
      <rect x={x + 4} y={-height + 5} width={16} height={height * 0.28} fill="#fff" opacity={0.18} />
      <circle cx={x + 19} cy={-height * 0.42} r={1.5} fill="#e9c97a" />
    </>
  );
}

export function GarageDoor({
  x,
  width,
  height,
  trim,
}: Record<'x' | 'width' | 'height', number> & { trim: string }) {
  return (
    <>
      <rect x={x} y={-height} width={width} height={height} fill={trim} />
      <g fill="#6f6a60" opacity={0.42}>
        {[1, 2, 3].map((i) => (
          <rect key={i} x={x + 3} y={-height + (height * i) / 4} width={width - 6} height={1.5} />
        ))}
      </g>
    </>
  );
}
