import { answersFor, questionsFor, writePaper } from './index.ts';
import type { Answers, Block, PaperFacts, PaperId, Question } from './paper.ts';

const isSame = (one: Block | undefined, other: Block | undefined): boolean =>
  JSON.stringify(one) === JSON.stringify(other);

/** Something else than what is there, to see where on the paper an answer goes. */
function otherAnswer({ type, options, least = 1 }: Question, now: string): string {
  if (type === 'choice') return options?.find(({ id }) => id !== '' && id !== now)?.id ?? now;
  if (type === 'date') return now === '2001-02-03' ? '2002-03-04' : '2001-02-03';
  if (type === 'amount') return now === '7' ? '8' : '7';
  if (type === 'number') return String(now === String(least + 1) ? least + 2 : least + 1);
  return `${now} ypuf`.trim();
}

/** Where two texts start to differ. */
function firstDifference(one: string, other: string): number {
  let at = 0;
  while (at < one.length && one[at] === other[at]) at += 1;
  return at;
}

/** An empty line, or two boxes in a sentence with neither ticked. */
export const LINE_TO_FILL = /_{10,}|\( {3}\) is or \( {3}\) is not/g;

/** All of the boxes, or all of the empty lines. */
export const WHOLE = 'whole';

export const placeInList = (item: number, index: number): string => `${item}/${index}`;

/** Where the empty line starts that an answer fills in. */
function linesIn(before: string, after: string): number[] {
  if (before === after) return [];
  const at = firstDifference(before, after);
  const line = [...before.matchAll(LINE_TO_FILL)].find(
    ({ index, 0: { length } }) => index <= at && at < index + length,
  );
  return line ? [line.index] : [];
}

/** The places in a block that change with an answer. */
function placesIn(before: Block, after: Block): (number | string)[] {
  if (before.kind === 'boxes') return isSame(before, after) ? [] : [WHOLE];
  if (before.kind === 'room' && after.kind !== 'room') return [WHOLE];
  if (before.kind === 'facts' && after.kind === 'facts') {
    return before.rows.flatMap(([, value], i) => (after.rows[i]?.[1] === value ? [] : [i]));
  }
  if (before.kind === 'list' && after.kind === 'list' && before.items.length === after.items.length) {
    return before.items.flatMap((item, i) =>
      linesIn(item, after.items[i] ?? '').map((index) => placeInList(i, index)),
    );
  }
  return before.kind === 'text' && after.kind === 'text' ? linesIn(before.text, after.text) : [];
}

export const placeOf = (block: number, place: number | string): string => `${block} ${place}`;

const DEADLINE = ['receivedOn', 'days'];

/** Which question fills in which place on the paper, so that a tap on a line can lead to it. */
export function questionsBehind(id: PaperId, facts: PaperFacts, typed: Answers): ReadonlyMap<string, string> {
  const answers = answersFor(id, facts, typed);
  const questions = questionsFor(id, facts, typed);
  const { blocks } = writePaper(id, facts, answers);
  const behind = new Map<string, string>();
  const note = (question: Question, others: Answers) => {
    const other = otherAnswer(question, answers[question.id] ?? '');
    const changed = writePaper(id, facts, { ...others, [question.id]: other }).blocks;
    // An answer that adds a part moves what comes after it, so only the first change says anything then.
    const isMoved = changed.length !== blocks.length;
    const first = blocks.findIndex((block, i) => !isSame(block, changed[i]));
    blocks.forEach((block, i) => {
      const after = changed[i];
      if (!after || (isMoved && i !== first)) return;
      for (const place of placesIn(block, after)) {
        const key = placeOf(i, place);
        if (!behind.has(key)) behind.set(key, question.id);
      }
    });
  };
  for (const question of questions) note(question, answers);
  // A deadline needs a day and how many days, so neither fills it in alone.
  const pair = questions.filter((question) => DEADLINE.includes(question.id) && !answers[question.id]);
  const both = Object.fromEntries(pair.map((question) => [question.id, otherAnswer(question, '')]));
  for (const question of pair) note(question, { ...answers, ...both });
  return behind;
}
