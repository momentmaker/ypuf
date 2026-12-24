import type { House, HouseStyle } from '../../shared/house.ts';
import { Box, Door, type Drawing, GarageDoor, type Pane, Shape, Siding } from './shapes.tsx';
import { mix } from './sky.ts';

const SHADE = '#1b2230';

const gableColor = ({ walls, roof }: House) => mix(walls, roof, 0.22);

function ranch({ walls, roof, door }: House): Drawing {
  const trim = '#f7f3ea';
  return {
    trim,
    behind: (
      <>
        <Box x={34} y={-142} width={20} height={40} fill={roof} />
        <Box x={-112} y={-68} width={224} height={68} fill={walls} />
        <Siding x={-112} y={-68} width={224} height={68} step={9} />
        <Shape
          points={[
            [-126, -66],
            [-92, -118],
            [92, -118],
            [126, -66],
          ]}
          fill={roof}
        />
        <Shape
          points={[
            [-126, -66],
            [-92, -118],
            [-70, -118],
            [-100, -66],
          ]}
          fill="#fff"
          opacity={0.07}
        />
        <Box x={-112} y={-66} width={224} height={6} fill={SHADE} opacity={0.35} />
        <Door x={-14} height={46} color={door} trim={trim} />
        <GarageDoor x={26} width={74} height={50} trim={trim} />
      </>
    ),
    panes: [{ x: -98, y: -50, width: 70, height: 34, columns: 3, rows: 1, sill: 'lamp' }],
    pools: [[-98, 70]],
    eaves: [
      [-126, -65],
      [126, -65],
    ],
  };
}

function twoStory(house: House): Drawing {
  const { walls, roof, door } = house;
  const trim = '#f8f5ee';
  const gable = gableColor(house);
  return {
    trim,
    behind: (
      <>
        <Box x={-84} y={-196} width={18} height={44} fill={gable} />
        <Box x={-106} y={-132} width={140} height={132} fill={walls} />
        <Siding x={-106} y={-132} width={140} height={132} step={9} />
        <Shape
          points={[
            [-118, -130],
            [-82, -178],
            [12, -178],
            [46, -130],
          ]}
          fill={roof}
        />
        <Box x={-106} y={-130} width={140} height={6} fill={SHADE} opacity={0.3} />
        <Box x={24} y={-72} width={86} height={72} fill={walls} />
        <Siding x={24} y={-72} width={86} height={72} step={9} />
        <Shape
          points={[
            [28, -71],
            [67, -112],
            [106, -71],
          ]}
          fill={gable}
        />
        <Shape
          points={[
            [12, -68],
            [67, -124],
            [122, -68],
            [108, -68],
            [67, -110],
            [26, -68],
          ]}
          fill={roof}
        />
        <GarageDoor x={36} width={62} height={52} trim={trim} />
        <Box x={-38} y={-68} width={50} height={5} fill={roof} />
        <Box x={-36} y={-64} width={4} height={64} fill={trim} />
        <Box x={6} y={-64} width={4} height={64} fill={trim} />
        <Door x={-24} height={50} color={door} trim={trim} />
      </>
    ),
    panes: [
      { x: -94, y: -114, width: 30, height: 36 },
      { x: -50, y: -114, width: 24, height: 36, sill: 'plant' },
      { x: -8, y: -114, width: 30, height: 36 },
      { x: -96, y: -54, width: 46, height: 38, columns: 3, sill: 'lamp' },
    ],
    pools: [[-96, 46]],
    eaves: [
      [-118, -129],
      [46, -129],
    ],
  };
}

function farmhouse({ walls, roof, door }: House): Drawing {
  const trim = '#fdfbf5';
  return {
    trim,
    behind: (
      <>
        <Box x={-66} y={-140} width={132} height={140} fill={walls} />
        <Shape
          points={[
            [-66, -139],
            [0, -202],
            [66, -139],
          ]}
          fill={walls}
        />
        <Siding x={-66} y={-140} width={132} height={140} step={8} />
        <Shape
          points={[
            [-78, -138],
            [0, -214],
            [78, -138],
            [66, -138],
            [0, -200],
            [-66, -138],
          ]}
          fill={roof}
        />
        <Box x={-66} y={-62} width={132} height={62} fill={SHADE} opacity={0.16} />
        <Door x={-12} height={46} color={door} trim={trim} />
      </>
    ),
    panes: [
      { x: -12, y: -172, width: 24, height: 26 },
      { x: -48, y: -122, width: 28, height: 38 },
      { x: 20, y: -122, width: 28, height: 38, sill: 'plant' },
      { x: -54, y: -46, width: 30, height: 34 },
      { x: 26, y: -46, width: 30, height: 34, sill: 'lamp' },
    ],
    inFront: (
      <>
        <Shape
          points={[
            [-94, -60],
            [-78, -78],
            [78, -78],
            [94, -60],
          ]}
          fill={roof}
        />
        {[-86, -34, 29, 81].map((x) => (
          <Box key={x} x={x} y={-60} width={5} height={58} fill={trim} />
        ))}
        <Box x={-92} y={-4} width={184} height={4} fill="#b8b0a2" />
      </>
    ),
    pools: [[-54, 110]],
    eaves: [
      [-78, -137],
      [0, -213],
      [78, -137],
    ],
  };
}

function bungalow(house: House): Drawing {
  const { walls, roof, door } = house;
  const trim = '#f6efdf';
  return {
    trim,
    behind: (
      <>
        <Box x={-96} y={-68} width={192} height={68} fill={walls} />
        <Siding x={-96} y={-68} width={192} height={68} step={8} />
        <Shape
          points={[
            [-92, -67],
            [0, -122],
            [92, -67],
          ]}
          fill={mix(walls, '#ffffff', 0.3)}
        />
        <Shape
          points={[
            [-118, -70],
            [0, -140],
            [118, -70],
            [106, -64],
            [0, -124],
            [-106, -64],
          ]}
          fill={roof}
        />
        <Door x={-12} height={46} color={door} trim={trim} />
      </>
    ),
    panes: [
      { x: -16, y: -98, width: 32, height: 18, columns: 3, rows: 1 },
      { x: -78, y: -48, width: 46, height: 34, columns: 3, rows: 1, sill: 'plant' },
      { x: 32, y: -48, width: 46, height: 34, columns: 3, rows: 1 },
    ],
    inFront: [-96, 96].map((x) => (
      <g key={x}>
        <Shape
          points={[
            [x - 6, -66],
            [x + 6, -66],
            [x + 10, -22],
            [x - 10, -22],
          ]}
          fill={trim}
        />
        <Box x={x - 13} y={-22} width={26} height={22} fill="#a08c7c" />
      </g>
    )),
    pools: [
      [-78, 46],
      [32, 46],
    ],
    eaves: [
      [-118, -69],
      [0, -139],
      [118, -69],
    ],
  };
}

function cottage(house: House): Drawing {
  const { walls, roof, door } = house;
  const trim = '#fbf5e8';
  return {
    trim,
    behind: (
      <>
        <Box x={-46} y={-182} width={18} height={62} fill={gableColor(house)} />
        <Box x={-64} y={-76} width={128} height={76} fill={walls} />
        <Shape
          points={[
            [-60, -75],
            [0, -152],
            [60, -75],
          ]}
          fill={walls}
        />
        <Siding x={-64} y={-76} width={128} height={76} step={7} />
        <Shape
          points={[
            [-82, -72],
            [0, -178],
            [82, -72],
            [66, -72],
            [0, -156],
            [-66, -72],
          ]}
          fill={roof}
        />
        <Door x={-12} height={50} color={door} trim={trim} />
        <path d="M-15-50a15 13 0 0 1 30 0z" fill={roof} />
      </>
    ),
    panes: [
      { x: -11, y: -122, width: 22, height: 28 },
      { x: -50, y: -54, width: 28, height: 34, sill: 'plant' },
      { x: 24, y: -54, width: 28, height: 34 },
    ],
    pools: [[-50, 102]],
    eaves: [
      [-82, -71],
      [0, -177],
      [82, -71],
    ],
  };
}

function modern(house: House): Drawing {
  const { walls, roof, door } = house;
  const trim = '#34302e';
  return {
    trim,
    behind: (
      <>
        <Box x={-104} y={-78} width={208} height={78} fill={walls} />
        <Shape
          points={[
            [-104, -100],
            [104, -78],
            [-104, -76],
          ]}
          fill={walls}
        />
        <Box x={-104} y={-78} width={60} height={78} fill={mix(walls, '#a5622f', 0.72)} />
        {[9, 18, 27, 36, 45, 54].map((offset) => (
          <Box key={offset} x={-104 + offset} y={-78} width={1} height={78} fill="#000" opacity={0.2} />
        ))}
        <Door x={72} height={54} color={door} trim={trim} />
      </>
    ),
    panes: [{ x: -34, y: -60, width: 96, height: 58, columns: 4, rows: 1, sill: 'lamp' }],
    inFront: (
      <>
        <Shape
          points={[
            [-126, -112],
            [130, -84],
            [130, -75],
            [-126, -101],
          ]}
          fill={roof}
        />
        <Box x={-121} y={-101} width={4} height={101} fill="#6c6660" />
      </>
    ),
    pools: [[-34, 96]],
    eaves: [
      [-126, -100],
      [130, -74],
    ],
  };
}

function duplex(house: House): Drawing {
  const { walls, roof, door } = house;
  const trim = '#f7f3ea';
  const gable = gableColor(house);
  return {
    trim,
    behind: (
      <>
        <Box x={-110} y={-82} width={220} height={82} fill={walls} />
        <Siding x={-110} y={-82} width={220} height={82} step={8} />
        <Shape
          points={[
            [-122, -80],
            [-98, -132],
            [98, -132],
            [122, -80],
          ]}
          fill={roof}
        />
        {[-66, 66].map((middle) => (
          <g key={middle}>
            <Shape
              points={[
                [middle - 34, -80],
                [middle, -116],
                [middle + 34, -80],
              ]}
              fill={gable}
            />
            <Shape
              points={[
                [middle - 44, -78],
                [middle, -126],
                [middle + 44, -78],
                [middle + 34, -78],
                [middle, -114],
                [middle - 34, -78],
              ]}
              fill={roof}
            />
          </g>
        ))}
        <Box x={-1.5} y={-82} width={3} height={82} fill={trim} />
        <Door x={-34} height={48} color={door} trim={trim} />
        <Door x={10} height={48} color={door} trim={trim} />
      </>
    ),
    panes: [
      { x: -92, y: -54, width: 44, height: 36, columns: 3, sill: 'lamp' },
      { x: 48, y: -54, width: 44, height: 36, columns: 3, sill: 'plant' },
    ],
    pools: [
      [-92, 44],
      [48, 44],
    ],
    eaves: [
      [-122, -79],
      [122, -79],
    ],
  };
}

function triplex(house: House): Drawing {
  const { walls, roof, door } = house;
  const trim = '#f7f3ea';
  const gable = gableColor(house);
  const homes = [-120, -40, 40];
  return {
    trim,
    behind: (
      <>
        {homes.map((x, i) => (
          <g key={x}>
            <Box x={x} y={-88} width={80} height={88} fill={i === 1 ? mix(walls, gable, 0.35) : walls} />
            <Siding x={x} y={-88} width={80} height={88} step={8} />
            <Shape
              points={[
                [x, -86],
                [x + 40, -128],
                [x + 80, -86],
              ]}
              fill={gable}
            />
            <Shape
              points={[
                [x - 7, -84],
                [x + 40, -138],
                [x + 87, -84],
                [x + 76, -84],
                [x + 40, -125],
                [x + 4, -84],
              ]}
              fill={roof}
            />
            <Door x={x + 48} height={48} color={door} trim={trim} />
          </g>
        ))}
      </>
    ),
    panes: homes.map((x, i) => ({
      x: x + 9,
      y: -56,
      width: 30,
      height: 36,
      sill: i === 1 ? ('plant' as const) : ('lamp' as const),
    })),
    pools: homes.map((x) => [x + 9, 30]),
    eaves: homes.flatMap((x) => [
      [x - 7, -83],
      [x + 40, -137],
      [x + 87, -83],
    ]),
  };
}

function fourplex(house: House): Drawing {
  const { walls, roof, door } = house;
  const trim = '#f6f2e9';
  const gable = gableColor(house);
  const sides = [-96, 40];
  return {
    trim,
    behind: (
      <>
        <Box x={-108} y={-140} width={216} height={140} fill={walls} />
        <Siding x={-108} y={-140} width={216} height={140} step={9} />
        <Shape
          points={[
            [-120, -138],
            [-84, -182],
            [84, -182],
            [120, -138],
          ]}
          fill={roof}
        />
        <Box x={-30} y={-140} width={60} height={140} fill={gable} />
        <Shape
          points={[
            [-38, -138],
            [0, -176],
            [38, -138],
          ]}
          fill={gable}
        />
        <Shape
          points={[
            [-44, -136],
            [0, -186],
            [44, -136],
            [34, -136],
            [0, -174],
            [-34, -136],
          ]}
          fill={roof}
        />
        <Box x={-108} y={-72} width={216} height={3} fill={SHADE} opacity={0.16} />
        <Box x={-34} y={-62} width={68} height={6} fill={roof} />
        <Door x={-26} height={48} color={door} trim={trim} />
        <Door x={2} height={48} color={door} trim={trim} />
      </>
    ),
    panes: [
      ...sides.flatMap((x): Pane[] => [
        { x, y: -120, width: 56, height: 36, columns: 3, sill: 'plant' },
        { x, y: -50, width: 56, height: 36, columns: 3, sill: 'lamp' },
      ]),
      { x: -12, y: -118, width: 24, height: 32 },
    ],
    pools: sides.map((x) => [x, 56]),
    eaves: [
      [-120, -137],
      [120, -137],
    ],
  };
}

function townhouse(house: House): Drawing {
  const { walls, roof, door } = house;
  const trim = '#f8f4ea';
  const neighbor = mix(walls, '#d9d4c8', 0.6);
  const neighborRoof = mix(roof, '#d9d4c8', 0.35);
  const besideX = [-106, 38];
  return {
    trim,
    behind: (
      <>
        {besideX.map((x) => (
          <g key={x}>
            <Box x={x} y={-142} width={68} height={142} fill={neighbor} />
            <Box x={x - 3} y={-150} width={74} height={10} fill={neighborRoof} />
            {[12, 38].map((offset) => (
              <g key={offset}>
                <PlainWindow x={x + offset} y={-124} trim={trim} />
                <PlainWindow x={x + offset} y={-80} trim={trim} />
              </g>
            ))}
            <Box x={x + 22} y={-42} width={24} height={42} fill={neighborRoof} />
          </g>
        ))}
        <Box x={-38} y={-154} width={76} height={154} fill={walls} />
        <Siding x={-38} y={-154} width={76} height={154} step={8} />
        <Shape
          points={[
            [-44, -152],
            [0, -196],
            [44, -152],
          ]}
          fill={roof}
        />
        <Box x={-6} y={-6} width={36} height={6} fill="#b8b0a2" />
        <Door x={2} height={50} color={door} trim={trim} />
      </>
    ),
    panes: [
      { x: -27, y: -136, width: 20, height: 30 },
      { x: 7, y: -136, width: 20, height: 30, sill: 'plant' },
      { x: -27, y: -92, width: 20, height: 30 },
      { x: 7, y: -92, width: 20, height: 30 },
      { x: -30, y: -48, width: 24, height: 32, sill: 'lamp' },
    ],
    pools: [[-30, 26]],
    eaves: [
      [-44, -151],
      [0, -195],
      [44, -151],
    ],
  };
}

function PlainWindow({ x, y, trim }: { x: number; y: number; trim: string }) {
  return (
    <>
      <Box x={x - 2} y={y - 2} width={22} height={30} fill={trim} />
      <Box x={x} y={y} width={18} height={26} fill="#4d6a86" />
    </>
  );
}

function apartments(house: House): Drawing {
  const { walls, roof, door } = house;
  const trim = '#f5f1e8';
  const columns = [-94, -56, 32, 70];
  const upstairs = [-158, -108].flatMap((y) =>
    columns.map((x): Pane => ({ x, y, width: 24, height: 30, rows: 1 })),
  );
  return {
    trim,
    behind: (
      <>
        <Box x={-108} y={-176} width={216} height={176} fill={walls} />
        <Siding x={-108} y={-176} width={216} height={176} step={10} />
        <Box x={-20} y={-184} width={40} height={184} fill={gableColor(house)} />
        <Box x={-114} y={-184} width={94} height={11} fill={roof} />
        <Box x={20} y={-184} width={94} height={11} fill={roof} />
        <Box x={-24} y={-194} width={48} height={11} fill={roof} />
        {[-122, -72].map((y) => (
          <Box key={y} x={-108} y={y} width={216} height={2} fill="#000" opacity={0.14} />
        ))}
        <Box x={-26} y={-62} width={52} height={7} fill={roof} />
        <Door x={-12} height={48} color={door} trim={trim} />
      </>
    ),
    panes: [
      { x: -8, y: -158, width: 16, height: 30, columns: 1 },
      { x: -8, y: -108, width: 16, height: 30, columns: 1 },
      ...upstairs,
      ...columns.map((x): Pane => ({ x, y: -54, width: 24, height: 32, rows: 1 })),
    ],
    pools: [
      [-94, 62],
      [32, 62],
    ],
    eaves: [
      [-114, -172],
      [114, -172],
    ],
  };
}

function shop({ walls, roof, door }: House): Drawing {
  const trim = '#f4efe4';
  const stripes = Array.from({ length: 12 }, (_, i) => -102 + i * 17);
  return {
    trim,
    behind: (
      <>
        <Box x={-108} y={-116} width={216} height={116} fill={walls} />
        <Box x={-114} y={-124} width={228} height={11} fill={roof} />
        <Box x={-62} y={-106} width={124} height={20} fill={trim} />
        <Box x={-50} y={-98} width={100} height={4} fill={roof} opacity={0.55} />
        <Door x={-12} height={52} color={door} trim={trim} />
      </>
    ),
    panes: [
      { x: -96, y: -56, width: 72, height: 46, columns: 3, rows: 1, sill: 'lamp' },
      { x: 24, y: -56, width: 72, height: 46, columns: 3, rows: 1, sill: 'plant' },
    ],
    inFront: stripes.map((x, i) => (
      <path key={x} d={`M${x} -78h17v14a8.5 7 0 0 1-17 0z`} fill={i % 2 === 0 ? door : trim} />
    )),
    pools: [
      [-96, 72],
      [24, 72],
    ],
    eaves: [
      [-114, -112],
      [114, -112],
    ],
  };
}

function land({ door }: House): Drawing {
  const wood = '#8a7660';
  return {
    trim: '#4b423a',
    behind: (
      <>
        <path d="M-134 2c40-20 92-26 140-18s92 6 128 18z" fill="#8fa46a" />
        {[-112, -70, 40, 82, 122].map((x) => (
          <Box key={x} x={x} y={-42} width={6} height={42} fill={wood} />
        ))}
        {[-34, -18].map((y) => (
          <g key={y} fill={wood}>
            <Box x={-122} y={y} width={92} height={4} />
            <Box x={40} y={y} width={94} height={4} />
          </g>
        ))}
        <g fill={door}>
          <Box x={-26} y={-34} width={58} height={4} />
          <Box x={-26} y={-20} width={58} height={4} />
          <Box x={-26} y={-7} width={58} height={4} />
          <path d="M-26-4 28-34h4v3L-22-3h-4z" />
        </g>
        <Box x={-34} y={-78} width={7} height={78} fill={wood} />
        <Box x={33} y={-54} width={7} height={54} fill={wood} />
        <path d="M-28-72h22" stroke="#4b423a" strokeWidth={3} />
      </>
    ),
    panes: [{ x: -13, y: -66, width: 10, height: 14, columns: 1, rows: 1 }],
    pools: [[-20, 26]],
    eaves: [
      [-122, -35],
      [-30, -35],
    ],
  };
}

export const BUILDINGS: Record<HouseStyle, (house: House) => Drawing> = {
  ranch,
  two_story: twoStory,
  farmhouse,
  bungalow,
  cottage,
  modern,
  duplex,
  triplex,
  fourplex,
  townhouse,
  apartments,
  shop,
  land,
};
