import type { ReactNode, Ref } from 'react';
import { LINE_TO_FILL, placeOf, WHOLE } from '../../shared/papers/blanks.ts';
import type { Block, Paper } from '../../shared/papers/paper.ts';
import { t } from '../../shared/translate.ts';
import './paper-sheet.css';

interface PaperSheetProps {
  paper: Paper;
  ref?: Ref<HTMLElement>;
  /** Which question fills in which place, from questionsBehind. */
  behind: ReadonlyMap<string, string>;
  /** Somebody tapped a place that this question fills in. */
  onAsk: (questionId: string) => void;
}

/** The paper itself, the way it prints. Always in English. */
export function PaperSheet({ paper, ref, behind, onAsk }: PaperSheetProps) {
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
              onClick={() => onAsk(questionId)}
            >
              {children}
            </button>
          );
        };
        return <Part key={i} block={block} tap={tap} />;
      })}
    </article>
  );
}

interface PartProps {
  block: Block;
  tap: (place: number | string, children: ReactNode) => ReactNode;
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

function Part({ block, tap }: PartProps) {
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
          {block.items.map((item) => (
            <li key={item}>{item}</li>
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
    case 'signatures':
      return (
        <table className="paper-signatures">
          <tbody>
            {block.people.map(({ name, role }, i) => (
              <tr key={i}>
                <td>{name ? `${name}, ${role}` : role}</td>
                <td>Date</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
  }
}
