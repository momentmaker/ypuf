import { wholeDollars } from '../../shared/packet.ts';
import { type TaxWorksheet, yearToWorkOn } from '../../shared/tax-time.ts';
import type { TaxOverview } from '../../shared/taxes.ts';
import type { CheckKind, YearEndCheck } from '../../shared/year-end.ts';
import { done, inLines, type Script } from './script.ts';
import { spokenDay } from './spoken.ts';

const nameOf = ({ nickname, street }: { nickname: string | null; street: string }) => nickname ?? street;

export const county: Script = async (use, { clusterId, day }) => {
  const today = day(0);
  const { properties, nextSeason } = await use<TaxOverview>(
    'Held each rental up against similar homes in the county’s records',
    'list_tax_cases',
    { clusterId, today },
  );
  const cases = properties.flatMap((one) => (one.case ? [{ ...one, case: one.case }] : []));
  const high = cases.filter(({ case: { verdict } }) => verdict === 'protest');
  const fair = cases.filter(({ case: { verdict } }) => verdict !== 'protest');
  const [first] = high;
  if (!first) {
    return done(
      'Not as far as I can tell. I found nothing in the county’s records to argue with.',
      '/taxes',
      'See the numbers',
    );
  }
  const isOpen = first.season?.isOpen ?? false;
  for (const one of high) {
    const { propertyId } = one;
    const words = isOpen
      ? `Wrote the letter for ${nameOf(one)}, with the evidence`
      : `Checked the homes behind the number for ${nameOf(one)}`;
    await use(words, 'get_protest_packet', { propertyId, today });
  }
  const lines = high.map((one) => {
    const { home, opinion, savings } = one.case;
    const saves = savings ? ` That’s about ${wholeDollars(savings.ifTheyAgree)} a year in tax.` : '';
    return `• ${nameOf(one)}: the county says ${wholeDollars(home.marketValue)}, and homes like it say ${wholeDollars(opinion ?? 0)}.${saves}`;
  });
  return done(
    inLines(
      `Yes, on ${high.length} of ${cases.length}.`,
      ...lines,
      fair.length > 0 && `${fair.map(nameOf).join(' and ')} looks fair, so I’d leave that alone.`,
      isOpen
        ? `The letters are ready. You sign and send them, because only an owner can. The last day is ${spokenDay(nextSeason.deadline)}.`
        : `It’s too late to protest ${first.case.home.taxYear}, but new values come in April. Ask me again then, and I’ll write the letters for you to sign. The last day for those is ${spokenDay(nextSeason.deadline)}.`,
    ),
    `/taxes/${first.propertyId}`,
    'See the case',
  );
};

/** What the AI can't decide by itself. */
const QUESTIONS: CheckKind[] = ['may_be_improvement', 'whole_mortgage', 'contractor'];

const sumOf = (amounts: (string | null)[]) =>
  Math.round(amounts.reduce((sum, amount) => sum + Number(amount ?? 0), 0));

export const taxes: Script = async (use, { clusterId, day }) => {
  const year = yearToWorkOn(day(0));
  const checks = await use<YearEndCheck[]>(`Looked for gaps in ${year}`, 'check_tax_year', {
    clusterId,
    year,
  });
  const noLand = checks.find(({ kind }) => kind === 'depreciation')?.propertyId;
  const { properties } = await use<TaxOverview>(
    'Looked up what the county says about land',
    'list_tax_cases',
    {
      clusterId,
      today: day(0),
    },
  );
  const missing = properties.find(({ propertyId }) => propertyId === noLand);
  const home = missing?.case?.home;
  const landSharePercent = home ? Math.round((home.landValue / home.marketValue) * 1000) / 10 : null;
  if (missing && landSharePercent !== null) {
    await use(`Filled in how much of ${nameOf(missing)} is land`, 'update_property', {
      propertyId: missing.propertyId,
      landSharePercent,
    });
  }
  const { columns } = await use<TaxWorksheet>('Added it all up, line by line', 'get_tax_worksheet', {
    clusterId,
    year,
  });
  const rent = sumOf(columns.map((column) => column.rent));
  const costs = sumOf(columns.map(({ totalExpenses }) => totalExpenses));
  const depreciation = sumOf(columns.map((column) => column.depreciation.total));
  const questions = QUESTIONS.flatMap((kind) => checks.find((check) => check.kind === kind) ?? []);
  return done(
    inLines(
      `Your ${year} sheet is filled in: ${wholeDollars(rent)} in rent and ${wholeDollars(costs)} in costs. ${wholeDollars(depreciation)} of that is depreciation.`,
      missing &&
        landSharePercent !== null &&
        `${nameOf(missing)} was missing how much of its price was land. The county’s numbers say ${landSharePercent}%, so I used that.`,
      questions.length > 0 && 'I’d ask you, or your tax preparer, about these:',
      ...questions.map(({ title }) => `• ${title}`),
    ),
    '/tax-time',
    'See the sheet',
  );
};
