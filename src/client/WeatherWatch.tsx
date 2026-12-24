import { useEffect } from 'react';
import { useRead } from './data.ts';
import { useSky } from './street/SkyProvider.tsx';

/** Puts the real weather at the first rental over every page. */
export function WeatherWatch() {
  const { data } = useRead('get_weather');
  const { showWeather } = useSky();
  const [here] = data ?? [];
  const sky = here?.sky ?? 'clear';
  const isFreezing = data?.some(({ freeze }) => freeze !== null) ?? false;
  useEffect(() => {
    showWeather(sky, isFreezing);
    return () => showWeather('clear', false);
  }, [sky, isFreezing, showWeather]);
  return null;
}
