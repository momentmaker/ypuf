import { type ReactNode, type Ref, useState } from 'react';
import { dayOf } from '../../shared/format.ts';
import { inEnglish } from '../../shared/own-papers.ts';
import { LINE_TO_FILL, placeInList, placeOf, WHOLE } from '../../shared/papers/blanks.ts';
import type { Block, Paper, PaperPhoto } from '../../shared/papers/paper.ts';
import { HOME_TIME_ZONE } from '../../shared/report.ts';
import type { SignedLine } from '../../shared/signing.ts';
import { t } from '../../shared/translate.ts';
import { fileUrl, smallUrl } from './FileThumb.tsx';
import { Drawn } from './SignaturePad.tsx';
import './paper-sheet.css';

const NOWHERE: ReadonlyMap<string, string> = new Map();

interface PaperSheetProps {
  paper: Paper;
  ref?: Ref<HTMLElement>;
  /** Which question fills in which place, from questionsBehind. */
  behind?: ReadonlyMap<string, string>;
  /** Somebody tapped a place that this question fills in. */
  onAsk?: (questionId: string) => void;
  /** Who has signed, for the lines at the end. */
  signers?: readonly SignedLine[];
  /** Where the photos on it are. */
  photoUrls?: PhotoUrls;
}

export interface PhotoUrls {
  small: (photoId: string) => string;
  large: (photoId: string) => string;
}

const OWN_PHOTOS: PhotoUrls = { small: smallUrl, large: fileUrl };

/** The paper itself, the way it prints. Always in English. */
export function PaperSheet({
  paper,
  ref,
  behind = NOWHERE,
  onAsk,
  signers = [],
  photoUrls = OWN_PHOTOS,
}: PaperSheetProps) {
  return (
    <article className="paper-sheet" lang="en" ref={ref}>
      <h2>{paper.title}</h2>
      {paper.blocks.map((block, i) => {
        const tap = (place: number | string, children: ReactNode) => {
          const questionId = behind.get(placeOf(i, place));
          if (questionId === undefined) return children;
          return (
            // The questions beside the paper are the way for a keyboard, so this doesn't stop it at every line.
            <button
              key={place}
              type="button"
              className="paper-tap"
              tabIndex={-1}
              title={t`Fill this in`}
              onClick={() => onAsk?.(questionId)}
            >
              {children}
            </button>
          );
        };
        return <Part key={i} block={block} tap={tap} signers={signers} photoUrls={photoUrls} />;
      })}
    </article>
  );
}

interface PartProps {
  block: Block;
  tap: (place: number | string, children: ReactNode) => ReactNode;
  signers: readonly SignedLine[];
  photoUrls: PhotoUrls;
}

function withLines(text: string, tap: PartProps['tap']): ReactNode[] {
  let from = 0;
  const parts: ReactNode[] = [];
  for (const { index, 0: line } of text.matchAll(LINE_TO_FILL)) {
    parts.push(text.slice(from, index), tap(index, line));
    from = index + line.length;
  }
  return [...parts, text.slice(from)];
}

/** What somebody put on their line. */
function OnTheLine({ name, typedName, strokes }: SignedLine) {
  if (strokes === null) return <span className="paper-typed">{typedName ?? name}</span>;
  return (
    <svg className="paper-drawn" viewBox="0 0 1000 300" role="img" aria-label={`Signature of ${name}`}>
      <Drawn strokes={strokes} />
    </svg>
  );
}

interface PaperPhotosProps {
  room: string;
  photos: PaperPhoto[];
  urls: PhotoUrls;
}

/** Small beside the others, and as wide as the paper after a tap. */
function PaperPhotos({ room, photos, urls }: PaperPhotosProps) {
  const [largeId, setLargeId] = useState<string | null>(null);
  const [gone, setGone] = useState<string[]>([]);
  // Not every browser can show the large one of an iPhone's photo.
  const [onlySmall, setOnlySmall] = useState<string[]>([]);
  return (
    <ul className="paper-photos">
      {photos.map(({ id, words }, i) => {
        const isLarge = id === largeId;
        const showsLarge = isLarge && !onlySmall.includes(id);
        const addTo = (all: string[]) => [...all, id];
        return (
          <li key={id} className={isLarge ? 'is-large' : ''}>
            {gone.includes(id) ? (
              <span>This photo is gone. </span>
            ) : (
              <button type="button" aria-expanded={isLarge} onClick={() => setLargeId(isLarge ? null : id)}>
                <img
                  src={showsLarge ? urls.large(id) : urls.small(id)}
                  alt={`${room}, ${i + 1} of ${photos.length}`}
                  loading="lazy"
                  onError={() => (showsLarge ? setOnlySmall(addTo) : setGone(addTo))}
                />
              </button>
            )}
            {words !== '' && <span>{words}</span>}
          </li>
        );
      })}
    </ul>
  );
}

function Part({ block, tap, signers, photoUrls }: PartProps) {
  switch (block.kind) {
    case 'page':
      return <h2 className="paper-page">{block.title}</h2>;
    case 'heading':
      return <h3>{block.text}</h3>;
    case 'text':
      return <p>{withLines(block.text, tap)}</p>;
    case 'legal':
      return (
        <p>
          <strong>
            <u>{block.text}</u>
          </strong>
        </p>
      );
    case 'list':
      return (
        <ul>
          {block.items.map((item, i) => (
            <li key={item}>{withLines(item, (index, line) => tap(placeInList(i, Number(index)), line))}</li>
          ))}
        </ul>
      );
    case 'boxes':
      return (
        <ul className="paper-boxes">
          {block.items.map(({ text, isTicked }) => (
            <li key={text}>{tap(WHOLE, `${isTicked ? '( X )' : '(   )'} ${text}`)}</li>
          ))}
        </ul>
      );
    case 'facts':
      return (
        <table className="paper-facts">
          <tbody>
            {block.rows.map(([label, value], i) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{tap(i, value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    case 'table':
      return (
        <table className="paper-table">
          <thead>
            <tr>
              {block.head.map((label) => (
                <th key={label} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, column) => (
                  <td key={block.head[column]}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    case 'room':
      return (
        <div className="paper-room">
          {tap(
            WHOLE,
            Array.from({ length: block.lines }, (_, i) => <span key={i} />),
          )}
        </div>
      );
    case 'photos':
      return <PaperPhotos room={block.room} photos={block.photos} urls={photoUrls} />;
    case 'sides':
      return (
        <div className="paper-sides">
          {block.sides.map(({ title, text, photos }) => (
            <div key={title}>
              <h4>{title}</h4>
              <p>{text}</p>
              {photos.length > 0 && (
                <PaperPhotos room={`${block.about}, ${title}`} photos={photos} urls={photoUrls} />
              )}
            </div>
          ))}
        </div>
      );
    case 'signatures':
      return (
        <table className="paper-signatures">
          <tbody>
            {block.people.map(({ name, role }, i) => {
              const signed = signers.find(
                (one) => one.name === name && one.role === role && one.signedAt !== null,
              );
              return (
                <tr key={i}>
                  <td>
                    {signed && <OnTheLine {...signed} />}
                    {name ? `${name}, ${role}` : role}
                  </td>
                  <td>
                    {signed?.signedAt && (
                      <span className="paper-signed-on">
                        {inEnglish(dayOf(signed.signedAt, HOME_TIME_ZONE))}
                      </span>
                    )}
                    Date
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      );
  }
}
