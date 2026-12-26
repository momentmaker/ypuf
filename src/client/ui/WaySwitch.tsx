import { Link, useLocation, useSearchParams } from 'react-router';
import type { PropertySummary } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { irsWay, type Spending, yourWay } from '../spending.ts';

const PARAM = 'by';
const YOURS = 'names';

/** Whether totals follow the tax form or the owner's own words. It is in the address, so a link keeps it. */
export function useWay(): { isYours: boolean; add: (all: (PropertySummary | undefined)[]) => Spending } {
  const [params] = useSearchParams();
  const isYours = params.get(PARAM) === YOURS;
  return { isYours, add: isYours ? yourWay : irsWay };
}

export function WaySwitch() {
  const [params] = useSearchParams();
  const { isYours } = useWay();
  const { state } = useLocation();
  const linkTo = (way: string | null) => {
    const next = new URLSearchParams(params);
    if (way) next.set(PARAM, way);
    else next.delete(PARAM);
    return `?${next}`;
  };
  return (
    <nav className="ways-switch" aria-label={t`How to add it up`}>
      <Link to={linkTo(YOURS)} replace state={state} aria-current={isYours || undefined}>{t`Your way`}</Link>
      <Link
        to={linkTo(null)}
        replace
        state={state}
        aria-current={isYours ? undefined : true}
      >{t`The IRS way`}</Link>
    </nav>
  );
}
