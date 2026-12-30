import { monthName } from '../../shared/format.ts';
import type { PastRent, RentState } from '../../shared/rent-history.ts';
import { t } from '../../shared/translate.ts';
import './rent-months.css';

const WORDS: Record<RentState, string> = {
  on_time: t`On time`,
  paid_late: t`Late, but paid`,
  open: t`Not in yet`,
  late: t`Late`,
};

const STATES = Object.keys(WORDS) as RentState[];

const statesIn = (rents: PastRent[]): RentState[] =>
  STATES.filter((state) => rents.some((one) => one.state === state));

/** One window for each rent, the newest on the right. It's lit where rent is late. */
export function RentMonths({ rents }: { rents: PastRent[] }) {
  if (rents.length === 0) return null;
  const count = (state: RentState) => rents.filter((one) => one.state === state).length;
  const words = statesIn(rents).map((state) => `${WORDS[state]}: ${count(state)}`);
  return (
    <span className="rent-months">
      <span className="unseen">{words.join(t`, `)}</span>
      {rents.map(({ on, state }) => (
        <i key={on} className={`rent-month ${state}`} title={`${monthName(on)}: ${WORDS[state]}`} />
      ))}
    </span>
  );
}

/** What the windows mean, for as many looks as there are on the page. */
export function RentMonthsKey({ rents }: { rents: PastRent[] }) {
  return (
    <p className="rent-months-key" aria-hidden="true">
      {statesIn(rents).map((state) => (
        <span key={state}>
          <i className={`rent-month ${state}`} />
          {WORDS[state]}
        </span>
      ))}
    </p>
  );
}
