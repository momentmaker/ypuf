import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import type { SkyKind } from '../../shared/weather.ts';
import { eveningSky } from './evening.ts';
import { LightPaints } from './Lot.tsx';
import {
  AUSTIN,
  isDaylight,
  type Light,
  lightAt,
  moonAt,
  type Place,
  placeOf,
  type Season,
  seasonAt,
  sunAt,
  underWeather,
} from './sky.ts';

const PLACE_KEY = 'ypuf.place';
const THEME_KEY = 'ypuf.theme';
const MS_PER_MINUTE = 60_000;

export type Theme = 'sun' | 'day' | 'night';

interface Sky {
  light: Light;
  sun: { height: number; hourAngle: number };
  moon: { height: number; hourAngle: number; phase: number };
  season: Season;
  place: Place;
  /** Someone has had rentals in this browser. */
  isKnownPlace: boolean;
  /** Which sky to show: the one over the owner's properties. */
  standAt: (state: string, zip: string) => void;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  weather: SkyKind;
  /** A hard freeze is on its way, or here. */
  isFreezing: boolean;
  showWeather: (weather: SkyKind, isFreezing: boolean) => void;
  /** Shows an evening instead of the real sky, with the sun this high. Null goes back. */
  showEvening: (height: number | null) => void;
}

const SkyContext = createContext<Sky | null>(null);

export function useSky(): Sky {
  const sky = use(SkyContext);
  if (!sky) throw new Error('useSky needs a SkyProvider above it');
  return sky;
}

function rememberedPlace(): Place {
  const [state, zip] = localStorage.getItem(PLACE_KEY)?.split(' ') ?? [];
  return state && zip ? placeOf(state, zip) : AUSTIN;
}

function rememberedTheme(): Theme {
  const saved = localStorage.getItem(THEME_KEY);
  return saved === 'day' || saved === 'night' ? saved : 'sun';
}

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, MS_PER_MINUTE);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return now;
}

const CLEAR = { weather: 'clear', isFreezing: false } as const;

export function SkyProvider({ children }: { children: ReactNode }) {
  const now = useNow();
  const [place, setPlace] = useState(rememberedPlace);
  const [theme, saveTheme] = useState(rememberedTheme);
  const [evening, showEvening] = useState<number | null>(null);
  const [{ weather, isFreezing }, setWeather] = useState<{ weather: SkyKind; isFreezing: boolean }>(CLEAR);

  const standAt = useCallback((state: string, zip: string) => {
    localStorage.setItem(PLACE_KEY, `${state} ${zip}`);
    setPlace(placeOf(state, zip));
  }, []);
  const setTheme = useCallback((next: Theme) => {
    localStorage.setItem(THEME_KEY, next);
    saveTheme(next);
  }, []);

  const showWeather = useCallback((next: SkyKind, freezes: boolean) => {
    setWeather({ weather: next, isFreezing: freezes });
  }, []);

  const sky = useMemo((): Sky => {
    const sun = sunAt(now, place);
    const real = {
      light: underWeather(lightAt(sun.height), weather),
      sun,
      moon: moonAt(now, place),
      weather,
      isFreezing,
    };
    return {
      ...(evening === null ? real : { ...eveningSky(evening), ...CLEAR }),
      season: seasonAt(now, place.state),
      place,
      isKnownPlace: localStorage.getItem(PLACE_KEY) !== null,
      standAt,
      theme,
      setTheme,
      showEvening,
      showWeather,
    };
  }, [now, place, standAt, theme, setTheme, evening, weather, isFreezing, showWeather]);

  const bySun = isDaylight(sky.sun.height) ? 'day' : 'night';
  const worksIn = evening !== null ? 'night' : theme === 'sun' ? bySun : theme;
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = worksIn;
    document.documentElement.style.setProperty('--night', sky.light.night.toFixed(3));
  }, [worksIn, sky.light.night]);

  return (
    <SkyContext value={sky}>
      <LightPaints ambient={sky.light.ambient} />
      {children}
    </SkyContext>
  );
}
