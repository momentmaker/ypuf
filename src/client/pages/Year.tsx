import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { listOf, localDate } from '../../shared/format.ts';
import type { House } from '../../shared/house.ts';
import { dollars } from '../../shared/money.ts';
import { MANAGER_PERCENT, managerCut } from '../../shared/report.ts';
import { handledWords, type YearInReview, yearLines } from '../../shared/year.ts';
import { useRead } from '../data.ts';
import { houseOf, useHomes } from '../properties.ts';
import { Icon } from '../ui/Icon.tsx';
import { Page } from '../ui/Shell.tsx';
import { drawYear, type YearWords } from '../year/draw-year.ts';
import { YearScene } from '../year/YearScene.tsx';
import { Failed } from './Failed.tsx';
import './year.css';
import { plural, t } from '../../shared/translate.ts';
import { tx } from '../rich.tsx';

const YEAR = /^\d{4}$/;

export function YearPage() {
  const today = localDate(new Date());
  const [params] = useSearchParams();
  const asked = params.get('of') ?? '';
  const {
    data: review,
    error,
    reload,
  } = useRead('get_year', {
    today,
    ...(YEAR.test(asked) ? { year: Number(asked) } : {}),
  });
  const { homes } = useHomes();
  if (error && !review) return <Failed error={error} onRetry={reload} />;
  const thisYear = Number(today.slice(0, 4));
  return (
    <Page
      title={t`Your year`}
      subtitle={review && `${review.year}${review.year === thisYear ? t` so far` : ''}`}
    >
      {review && homes && <Review review={review} houses={homes.map(houseOf)} thisYear={thisYear} />}
    </Page>
  );
}

interface ReviewProps {
  review: YearInReview;
  houses: House[];
  thisYear: number;
}

function Review({ review, houses, thisYear }: ReviewProps) {
  const { year, handled, total, rent, agentCount } = review;
  const [hasMoney, setHasMoney] = useState(true);
  const isPaid = Number(rent) > 0;
  if (total === 0 && !isPaid) {
    return (
      <>
        <p className="nothing">{tx`Nothing in the books for ${year}.`}</p>
        <OtherYears review={review} thisYear={thisYear} />
      </>
    );
  }
  return (
    <>
      <div className="year-review">
        <Picture
          houses={houses}
          words={{
            year,
            lines: yearLines(review, hasMoney),
            note: agentCount > 0 ? t`with help from my AI` : null,
          }}
        />
        <div className="year-words">
          <h2>{tx`${plural(total, 'thing')} handled`}</h2>
          {handled.length > 0 && <p>{listOf(handled.map(handledWords))}.</p>}
          {isPaid && (
            <p>
              {tx`${dollars(rent)} in rent came in. A manager who takes ${MANAGER_PERCENT}% would have kept ${dollars(managerCut(rent))} of it. You kept it.`}
            </p>
          )}
          {agentCount > 0 && <p>{tx`Your AI helped ${plural(agentCount, 'time')}.`}</p>}
          {isPaid && (
            <label className="check">
              <input
                type="checkbox"
                checked={hasMoney}
                onChange={(event) => setHasMoney(event.target.checked)}
              />
              {t`Put the money on the picture`}
            </label>
          )}
          <p className="soft">{t`The picture has no names and no addresses. Only your houses, asleep.`}</p>
        </div>
      </div>
      <OtherYears review={review} thisYear={thisYear} />
    </>
  );
}

interface Drawn {
  url: string;
  file: File;
}

/** Null until it's drawn. Draws it again when the words or the houses change. */
function useDrawing(words: YearWords, houses: House[]) {
  const scene = useRef<SVGSVGElement>(null);
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const [hasFailed, setFailed] = useState(false);
  const content = JSON.stringify({ words, houses });
  useEffect(() => {
    if (!scene.current) return;
    let isCurrent = true;
    const { words: shown } = JSON.parse(content) as { words: YearWords };
    drawYear(scene.current, shown).then(
      (blob) => {
        if (!isCurrent) return;
        const file = new File([blob], `my-street-${shown.year}.png`, { type: 'image/png' });
        setDrawn({ url: URL.createObjectURL(file), file });
      },
      (error: unknown) => {
        console.error(error);
        if (isCurrent) setFailed(true);
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [content]);
  useEffect(() => {
    if (!drawn) return;
    return () => URL.revokeObjectURL(drawn.url);
  }, [drawn]);
  return { scene, drawn, hasFailed };
}

function Picture({ houses, words }: { houses: House[]; words: YearWords }) {
  const { scene, drawn, hasFailed } = useDrawing(words, houses);
  const lines = listOf(words.lines.map(({ number, words: rest }) => `${number} ${rest}`));
  return (
    <figure className="year-picture">
      <div hidden>
        <YearScene ref={scene} houses={houses} />
      </div>
      <div className="year-frame">
        {drawn && <img src={drawn.url} alt={t`Lights out. My street in ${words.year}: ${lines}.`} />}
      </div>
      {hasFailed && (
        <p className="problem" role="alert">{t`This browser couldn’t draw the picture. Try another one.`}</p>
      )}
      {drawn && <SaveOrShare drawn={drawn} />}
    </figure>
  );
}

function SaveOrShare({ drawn: { url, file } }: { drawn: Drawn }) {
  const canShare = navigator.canShare?.({ files: [file] }) ?? false;
  // Closing the phone's share sheet counts as an error there. The picture can still be saved.
  const share = () => navigator.share({ files: [file] }).catch(() => {});
  return (
    <figcaption className="form-actions">
      {canShare && <button type="button" className="button" onClick={share}>{t`Share it`}</button>}
      <a
        className={`button ${canShare ? 'quiet' : ''}`}
        href={url}
        download={file.name}
      >{t`Save the picture`}</a>
    </figcaption>
  );
}

function OtherYears({ review: { year, firstYear }, thisYear }: { review: YearInReview; thisYear: number }) {
  const hasEarlier = firstYear !== null && firstYear < year;
  if (!hasEarlier && year >= thisYear) return null;
  return (
    <nav className="other-weeks" aria-label={t`Other years`}>
      {hasEarlier && (
        <Link to={`/year?of=${year - 1}`} className="back">
          <Icon name="back" size={18} />
          {year - 1}
        </Link>
      )}
      {year < thisYear && (
        <Link to={`/year?of=${year + 1}`} className="back forward">
          {year + 1}
          <Icon name="forward" size={18} />
        </Link>
      )}
    </nav>
  );
}
