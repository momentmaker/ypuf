import { useState } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { useMatches } from '../ui/useMatches.ts';
import { CalmHome } from './CalmHome.tsx';
import { APP } from './Frame.tsx';
import { ByItselfPage, MoneyPage, RentalPage, RentalsPage } from './Pages.tsx';
import { SampleProvider } from './state.tsx';
import './sample.css';

const PARTS = [
  { label: 'Calm home', to: APP, hint: 'Answer the four questions, and watch the street.' },
  {
    label: 'What ypuf does',
    to: `${APP}/by-itself`,
    hint: 'Everything it does without asking, and a switch for each.',
  },
  {
    label: 'Answer first',
    to: `${APP}/rentals/oakline`,
    hint: 'The sentence says it all. Tap a line to see more.',
  },
  { label: 'Short menu', to: `${APP}/money`, hint: 'Home, Rentals, and Money. Nothing else.' },
  { label: 'One box', to: `${APP}?add`, hint: 'Type “Marcus paid 1450”, or tap a photo of a receipt.' },
];

/** Shows the sample the way a computer or a phone does. It isn't part of the design. */
function Viewer() {
  const isSmall = useMatches('(max-width: 760px)');
  const [part, setPart] = useState(0);
  const [isPhone, setPhone] = useState(false);
  const [round, setRound] = useState(0);
  const shown = PARTS[part] ?? PARTS[0];
  if (isSmall) return <Navigate to={APP} replace />;
  return (
    <div className="viewer">
      <div className={`viewer-stage ${isPhone ? 'is-phone' : ''}`}>
        <iframe key={`${part} ${isPhone} ${round}`} src={shown?.to} title="Sample" />
      </div>
      <div className="viewer-bar">
        <ol>
          {PARTS.map(({ label }, i) => (
            <li key={label}>
              <button type="button" aria-pressed={i === part} onClick={() => setPart(i)}>
                {i + 1}. {label}
              </button>
            </li>
          ))}
        </ol>
        <p>{shown?.hint}</p>
        <button type="button" aria-pressed={!isPhone} onClick={() => setPhone(false)}>
          Computer
        </button>
        <button type="button" aria-pressed={isPhone} onClick={() => setPhone(true)}>
          Phone
        </button>
        <button type="button" onClick={() => setRound(round + 1)}>
          Start over
        </button>
      </div>
    </div>
  );
}

export function SampleRoutes() {
  return (
    <Routes>
      <Route index element={<Viewer />} />
      <Route
        path="app/*"
        element={
          <SampleProvider>
            <Routes>
              <Route index element={<CalmHome />} />
              <Route path="rentals" element={<RentalsPage />} />
              <Route path="rentals/oakline" element={<RentalPage />} />
              <Route path="money" element={<MoneyPage />} />
              <Route path="by-itself" element={<ByItselfPage />} />
            </Routes>
          </SampleProvider>
        }
      />
    </Routes>
  );
}
