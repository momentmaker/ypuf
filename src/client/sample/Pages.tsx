import { Link } from 'react-router';
import { HouseOnLot } from '../street/Lot.tsx';
import { useSky } from '../street/SkyProvider.tsx';
import { HOMES, MONEY, OAKLINE } from './data.ts';
import { APP, CalmPage, Folds } from './Frame.tsx';
import { useSample } from './state.tsx';

export function RentalsPage() {
  const { season } = useSky();
  const { waiting } = useSample();
  return (
    <CalmPage title="Rentals" sentence="Six places to live in, and only Unit C is empty.">
      <ul className="calm-homes">
        {HOMES.map(({ id, name, house, sentence, asking }) => (
          <li key={id}>
            {/* Only Oakline has a page in this sample. */}
            <Link
              to={`${APP}/rentals/oakline`}
              className={waiting.some(({ home }) => home === id) ? '' : 'off'}
            >
              <HouseOnLot house={house} season={season} />
              <span>
                <span className="calm-home-name">{name}</span>
                <span className="soft">{waiting.some(({ home }) => home === id) ? asking : sentence}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </CalmPage>
  );
}

export function RentalPage() {
  const oakline = HOMES.find(({ id }) => id === 'oakline');
  if (!oakline) return null;
  return (
    <CalmPage
      title={oakline.name}
      sentence={oakline.sentence}
      house={oakline.house}
      back={{ to: `${APP}/rentals`, label: 'Rentals' }}
    >
      <Folds folds={OAKLINE} />
      <p className="calm-also">
        Also here: <button type="button">photos and papers</button>,{' '}
        <button type="button">add a repair</button>, <button type="button">write an ad</button>, and{' '}
        <button type="button">edit the details</button>.
      </p>
    </CalmPage>
  );
}

export function MoneyPage() {
  return (
    <CalmPage title="Money" sentence="December has made you $3,912 so far. Two rents are late.">
      <Folds folds={MONEY} />
    </CalmPage>
  );
}

export function ByItselfPage() {
  const { habits, turn } = useSample();
  return (
    <CalmPage
      title="What ypuf does"
      sentence="It does these without asking. Turn off what you’d rather do yourself."
      back={{ to: APP, label: 'Home' }}
    >
      <ul className="rows calm-habits">
        {habits.map(({ id, what, last, isOn }) => (
          <li key={id}>
            <label className="row">
              <span className="grow">
                <span className="name">{what}</span>
                <span className="soft">{last}</span>
              </span>
              <input
                type="checkbox"
                role="switch"
                aria-checked={isOn}
                checked={isOn}
                onChange={(event) => turn(id, event.target.checked)}
              />
            </label>
          </li>
        ))}
      </ul>
      <p className="calm-promise">
        It always asks before it signs, deletes, or spends anything, and before anything goes to a court or
        the county. Whatever it did, you can undo.
      </p>
    </CalmPage>
  );
}
