import { placeWords, troubleWords, unitWords } from './buildings.ts';
import { CATEGORIES } from './categories.ts';
import { capitalize, count, dayName, dayOf, deadline, listOf, longDay, wholeAmount } from './format.ts';
import type { Asked, Home, HomeProperty } from './home.ts';
import { dollars, fromCents, toCents } from './money.ts';
import { mailLines } from './need-words.ts';
import type { AskedAt, Question } from './questions.ts';
import { roleAllows } from './roles.ts';
import { isEnglish, known, plural, say, t } from './translate.ts';

export interface QuestionWords {
  /** One sentence that says it all. */
  title: string;
  /** What somebody needs to know to answer it. */
  about: string;
  /** Words that are ready to go out. */
  draft: { to: string; words: string } | null;
}

type Of<Kind extends Asked['kind']> = Extract<Asked, { kind: Kind }>;
type PageAsked = Extract<Asked, { recordId: string }>;

const named = ({ nickname, street }: HomeProperty): string => nickname ?? street;

const placeOf = ({ need, home }: AskedAt): string => {
  const unit = 'unit' in need ? need.unit : null;
  return unit ? [named(home), unitWords(unit)].join(isEnglish() ? ', ' : ' ') : named(home);
};

const whoIn = (need: PageAsked): string => listOf(need.who ?? []);
const isMany = (need: PageAsked): boolean => (need.who?.length ?? 0) > 1;

const daysSince = (day: string, today: string): number =>
  Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000);

const sentence = (words: string): string => (/[.!?。！？]$/.test(words) ? words : t`${words}.`);

function rentWords(one: AskedAt, need: PageAsked, today: string): QuestionWords {
  const who = whoIn(need);
  const days = plural(daysSince(need.due ?? today, today), 'day');
  const { phones = [], body = '', lastSentAt = null } = need.reminder ?? {};
  const [first] = roleAllows(one.home.role, 'manager') ? phones : [];
  const owed = t`${dollars(need.amount ?? '0')} for ${placeOf(one)}.`;
  const reminded = lastSentAt === null ? null : t`You reminded them ${dayName(dayOf(lastSentAt), today)}.`;
  const ready = first && (reminded === null ? t`A text is ready.` : t`Another text is ready.`);
  return {
    title: isMany(need) ? t`${who} are ${days} late.` : t`${who} is ${days} late.`,
    about: [owed, reminded, ready].filter(Boolean).join(isEnglish() ? ' ' : ''),
    draft: first ? { to: first.name.split(' ')[0] ?? first.name, words: body } : null,
  };
}

function billWords(one: AskedAt, need: Of<'bill'>, today: string): Omit<QuestionWords, 'draft'> {
  const title = t`${known(need.title)}, ${deadline(need.due, today)}.`;
  const place = placeOf(one);
  if (need.amount !== null) return { title, about: t`${dollars(need.amount)} for ${place}.` };
  const about =
    need.estimate === null
      ? t`For ${place}. Type in the amount once the bill is here.`
      : t`About ${wholeAmount(need.estimate)} for ${place}. Type in the amount once the bill is here.`;
  return { title, about };
}

function deadlineWords(one: AskedAt, need: PageAsked, today: string): Omit<QuestionWords, 'draft'> {
  const [who, place, due] = [whoIn(need), placeOf(one), need.due ?? today];
  switch (need.about) {
    case 'deposit': {
      const amount = dollars(need.amount ?? '0');
      return {
        title: isMany(need)
          ? t`${who} get ${amount} back, ${deadline(due, today)}.`
          : t`${who} gets ${amount} back, ${deadline(due, today)}.`,
        about: t`Or say what you keep, and why. ${place}.`,
      };
    }
    case 'rekey':
      return {
        title: t`Change the locks, ${deadline(due, today)}.`,
        about: t`${who} just moved in at ${place}.`,
      };
    case 'lease_end':
      return {
        title: t`The lease with ${who} ends ${longDay(due, today)}.`,
        about: t`What should the new rent be? ${place}.`,
      };
    case 'notice':
      return { title: t`${who} had until ${longDay(due, today)}.`, about: t`Are they out? ${place}.` };
    default:
      return { title: t`${say(need.title)}, ${deadline(due, today)}.`, about: t`${place}.` };
  }
}

function pageWords(one: AskedAt, need: PageAsked, today: string): Omit<QuestionWords, 'draft'> {
  const name = named(one.home);
  const since = need.since === null ? null : dayName(need.since, today);
  const by = need.due === null ? null : deadline(need.due, today);
  switch (need.kind) {
    case 'deadline':
      return deadlineWords(one, need, today);
    case 'repair':
      return {
        title: sentence(troubleWords(need.title)),
        about: since === null ? t`${name}.` : t`Reported ${since}. ${name}.`,
      };
    case 'application':
      return {
        title: sentence(say(need.title)),
        about: by === null ? t`For ${placeOf(one)}.` : t`For ${placeOf(one)}. Answer ${by}.`,
      };
    case 'message':
      return { title: t`A message is ready to send.`, about: t`“${need.title}”, for ${name}.` };
    case 'protest':
      return {
        title: by === null ? sentence(say(need.title)) : t`${say(need.title)}, ${by}.`,
        about:
          need.amount === null ? t`${name}.` : t`Worth about ${wholeAmount(need.amount)} a year. ${name}.`,
      };
    case 'hearing':
      return {
        title:
          need.due === null ? sentence(say(need.title)) : t`${say(need.title)}, ${longDay(need.due, today)}.`,
        about: t`${name}.`,
      };
    case 'equipment':
      return { title: sentence(placeWords(need.title)), about: t`${name}.` };
    default:
      return {
        title: sentence(say(need.title)),
        about: since === null ? t`${name}.` : t`${name}, since ${since}.`,
      };
  }
}

/** Three times the same way, and ypuf offers to take over. */
function offerWords({ home }: AskedAt, { title, offer }: Of<'offer'>): Omit<QuestionWords, 'draft'> {
  switch (offer.kind) {
    case 'bill':
      return {
        title: t`${known(title)}: paid on the day, three times.`,
        about: t`Should ypuf write it down by itself from now on? It never moves money.`,
      };
    case 'reminders':
      return {
        title: t`You wrote to late tenants three times.`,
        about: t`Should ypuf email them from now on, ${plural(offer.days, 'day')} after rent was due?`,
      };
    case 'store': {
      const where = offer.name ?? CATEGORIES[offer.category].label;
      return {
        title: t`You filed ${title} the same way three times.`,
        about: t`Should ypuf file the next one by itself? ${where}, ${named(home)}.`,
      };
    }
  }
}

function oneThing(one: AskedAt, today: string): QuestionWords {
  const { need, home } = one;
  switch (need.kind) {
    case 'rent':
      return rentWords(one, need, today);
    case 'bill':
      return { ...billWords(one, need, today), draft: null };
    case 'receipt':
      return {
        title: t`Where’s the receipt for “${need.title}”?`,
        about: t`${dollars(need.amount)}, spent ${dayName(need.spentOn, today)} at ${named(home)}.`,
        draft: null,
      };
    case 'offer':
      return { ...offerWords(one, need), draft: null };
    case 'request':
      return {
        title: t`${need.agent} asks for your yes.`,
        about: t`${sentence(say(need.title))} ${named(home)}.`,
        draft: null,
      };
    default:
      return { ...pageWords(one, need, today), draft: null };
  }
}

const centsIn = (question: Question): number =>
  question.reduce((sum, { need }) => {
    const estimate = 'estimate' in need ? need.estimate : null;
    return sum + toCents(need.amount ?? estimate ?? '0');
  }, 0);

function severalThings(question: Question, today: string): Omit<QuestionWords, 'draft'> {
  const [one, second] = question;
  const { need } = one;
  const many = capitalize(count(question.length));
  const total = fromCents(centsIn(question));
  switch (need.kind) {
    case 'bill': {
      const homes = new Set(question.map((each) => each.home.id)).size;
      const title = t`${known(need.title)} for ${plural(homes, 'home')}, ${deadline(need.due, today)}.`;
      if (need.amount !== null) return { title, about: t`${dollars(total)} in all.` };
      return {
        title,
        about:
          toCents(total) === 0
            ? t`Type in each amount once the bills are here.`
            : t`About ${wholeAmount(total)} in all. Type in each amount once the bills are here.`,
      };
    }
    case 'receipt':
      return {
        title: t`${many} receipts are missing.`,
        about: t`${dollars(total)} in all. They count at tax time.`,
      };
    case 'application':
      return {
        title: t`${many} people want ${placeOf(one)}.`,
        about: need.due === null ? '' : t`Answer the first ${deadline(need.due, today)}.`,
      };
    case 'request':
      return {
        title: t`${need.agent} has ${count(question.length)} questions.`,
        about: t`The first one: ${sentence(say(need.title))}`,
      };
    case 'message': {
      const [first, next] = [one, second].map(
        (each) => each && t`“${each.need.title}” for ${named(each.home)}`,
      );
      return {
        title: t`${many} messages are ready to send.`,
        about: t`${listOf([first ?? '', next ?? ''])}.`,
      };
    }
    case 'protest':
      return {
        title: t`${many} homes are worth a tax protest.`,
        about: t`About ${wholeAmount(total)} a year in all, ${deadline(need.due ?? today, today)}.`,
      };
    default: {
      const ends = question.map(
        (each) => t`${named(each.home)} on ${longDay(each.need.due ?? today, today)}`,
      );
      return { title: t`${many} leases end soon.`, about: t`${listOf(ends)}.` };
    }
  }
}

export function questionWords(question: Question, today: string): QuestionWords {
  return question.length === 1
    ? oneThing(question[0], today)
    : { ...severalThings(question, today), draft: null };
}

/** The mailbox asks last, because nothing in it belongs to a house. */
export const mailWords = (mailbox: Home['mailbox']): Omit<QuestionWords, 'draft'> => ({
  title: t`There’s mail.`,
  about: t`${capitalize(listOf(mailLines(mailbox)))}.`,
});

/** How much there is to do today, at the top of the sky. */
export function headline(questions: number): string {
  if (questions === 0) return t`All unf*ed.`;
  return questions === 1 ? t`One thing today.` : t`${capitalize(count(questions))} things today.`;
}
