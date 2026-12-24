/** Finds the words for people in a source file, by the marks that `t`, `tx`, and `plural` leave. */

interface Template {
  parts: string[];
}

const ESCAPES: Record<string, string> = { n: '\n', t: '\t' };

function skipString(code: string, start: number): number {
  let at = start + 1;
  while (code[at] !== code[start]) at += code[at] === '\\' ? 2 : 1;
  return at + 1;
}

/** `start` is just after the "${". Gives back where the matching "}" is. */
function skipValue(code: string, start: number): number {
  let depth = 0;
  let at = start;
  for (;;) {
    const char = code[at];
    if (char === undefined) throw new Error('A value in a template never ends');
    if (char === '}' && depth === 0) return at;
    if (char === '`') at = readTemplate(code, at).end;
    else if ((char === "'" || char === '"') && isQuote(code, at)) at = skipString(code, at);
    else {
      if (char === '{') depth += 1;
      if (char === '}') depth -= 1;
      at += 1;
    }
  }
}

/** An apostrophe in the text between tags isn't a quote. */
const isQuote = (code: string, at: number): boolean => /[\s([{,:?=!&|<>+]/.test(code[at - 1] ?? ' ');

/** `start` is the opening backtick. */
function readTemplate(code: string, start: number): Template & { end: number } {
  const parts: string[] = [];
  let text = '';
  let at = start + 1;
  while (code[at] !== '`') {
    if (at >= code.length) throw new Error('A template never ends');
    if (code[at] === '\\') {
      const next = code[at + 1] ?? '';
      text += ESCAPES[next] ?? next;
      at += 2;
    } else if (code.startsWith('${', at)) {
      at = skipValue(code, at + 2) + 1;
      parts.push(text);
      text = '';
    } else {
      text += code[at];
      at += 1;
    }
  }
  return { parts: [...parts, text], end: at + 1 };
}

const keyOf = (parts: readonly string[]): string => parts.reduce((key, part, i) => `${key}{${i - 1}}${part}`);

/** The key of the text that starts here, such as 'Save' or `Pay ${amount}`. Null when there is none. */
function keyAt(code: string, start: number): string | null {
  if (code[start] === '`') return keyOf(readTemplate(code, start).parts);
  if (code[start] !== "'" && code[start] !== '"') return null;
  return code.slice(start + 1, skipString(code, start) - 1).replace(/\\(.)/g, '$1');
}

/** The second argument of a call, when it is plain text. `start` is just after the opening parenthesis. */
function secondText(code: string, start: number): string | null {
  let depth = 0;
  for (let at = start; at < code.length; at += 1) {
    const char = code[at];
    if (char === '(' || char === '[' || char === '{') depth += 1;
    if (char === ')' || char === ']' || char === '}') depth -= 1;
    if (depth < 0) return null;
    if (char === ',' && depth === 0) return keyAt(code, at + 1 + code.slice(at + 1).search(/\S/));
  }
  return null;
}

export function keysIn(code: string): string[] {
  const templates = [...code.matchAll(/(?<![\w.$’])tx?`/g)].map((match) => {
    return keyOf(readTemplate(code, match.index + match[0].length - 1).parts);
  });
  const counted = [...code.matchAll(/(?<!function )\b(?:plural|some)\(/g)].flatMap((match) => {
    const noun = secondText(code, match.index + match[0].length);
    return noun === null ? [] : [`{0} ${noun}`];
  });
  const nouns = [...code.matchAll(/\bnoun: '([^']+)'/g)].map(([, noun]) => `{0} ${noun}`);
  return [...templates, ...counted, ...nouns];
}

/** What `new AppError(code, message)` says, when the message is written right there. */
export function errorsIn(code: string): string[] {
  return [...code.matchAll(/new AppError\(/g)].flatMap(
    (match) => secondText(code, match.index + match[0].length) ?? [],
  );
}
