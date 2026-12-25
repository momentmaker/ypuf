import type { Ref } from 'react';
import { NOT_A_LAWYER } from '../../shared/papers/index.ts';
import type { Block, Paper } from '../../shared/papers/paper.ts';
import './paper-sheet.css';

/** The paper itself, the way it prints. Always in English. */
export function PaperSheet({ paper, ref }: { paper: Paper; ref?: Ref<HTMLElement> }) {
  return (
    <article className="paper-sheet" lang="en" ref={ref}>
      <h2>{paper.title}</h2>
      {paper.blocks.map((block, i) => (
        <Part key={i} block={block} />
      ))}
      <p className="paper-end">{NOT_A_LAWYER}</p>
    </article>
  );
}

function Part({ block }: { block: Block }) {
  switch (block.kind) {
    case 'page':
      return <h2 className="paper-page">{block.title}</h2>;
    case 'heading':
      return <h3>{block.text}</h3>;
    case 'text':
      return <p>{block.text}</p>;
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
            <li key={text}>
              {isTicked ? '( X )' : '(   )'} {text}
            </li>
          ))}
        </ul>
      );
    case 'facts':
      return (
        <table className="paper-facts">
          <tbody>
            {block.rows.map(([label, value]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{value}</td>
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
          {Array.from({ length: block.lines }, (_, i) => (
            <span key={i} />
          ))}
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
