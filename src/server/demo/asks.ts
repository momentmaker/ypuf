import { APPLICANT_CHECKS, type Application, applicantNames, timesTheRent } from '../../shared/applying.ts';
import { CATEGORIES } from '../../shared/categories.ts';
import { daysAfter, monthsAfter } from '../../shared/dates.ts';
import type { DemoAnswer, DemoAskId, DemoStep } from '../../shared/demo.ts';
import { listOf } from '../../shared/format.ts';
import type { Home } from '../../shared/home.ts';
import {
  FREEZE_RULE_WORDS,
  type HouseRules,
  reminderRuleWords,
  repairRuleWords,
  VISIT_RULE_WORDS,
} from '../../shared/house-rules.ts';
import { dollars, fromCents } from '../../shared/money.ts';
import type { Proof, ProofGap } from '../../shared/proof.ts';
import type {
  BankLineList,
  Lease,
  LeaseDetail,
  ListedFile,
  ListingDetail,
  PropertyWithOwners,
} from '../../shared/records.ts';
import type { PriceAnswer, Repair, Vendor } from '../../shared/repairs.ts';
import {
  MANAGER_PERCENT,
  managerCut,
  managerWords,
  moneyWords,
  openCount,
  reportSections,
  type WeekReport,
} from '../../shared/report.ts';
import { STATE_RULES } from '../../shared/state-rules.ts';
import { plural } from '../../shared/translate.ts';
import { freezeNight, type LocalWeather } from '../../shared/weather.ts';
import { handledWords, wholeDollars, type YearInReview } from '../../shared/year.ts';
import { PAINT } from './paint-receipt.ts';
import { type Answer, done, inLines, type Script, type Use } from './script.ts';
import { spokenDay } from './spoken.ts';
import type { Stage } from './stage.ts';
import { county, taxes } from './tax-asks.ts';

const ALREADY = 'That’s already taken care of. Start the demo over to watch me do it again.';

interface Parked {
  approvalId: string;
}

/** Sending is never the AI's call. It asks, and the visitor answers on the real page. */
async function askToSend(
  use: Use,
  letter: { leaseId: string; subject: string; body: string },
  says: string,
): Promise<Answer> {
  const { id: messageId } = await use('Wrote the message', 'draft_message', letter);
  const { approvalId } = await use<Parked>('Asked you before sending it', 'send_message', { messageId });
  return { says, next: { to: `/approvals/${approvalId}`, label: 'Read it and answer' }, isWaiting: true };
}

const leaseOf = async (use: Use, { clusterId, day }: Stage, name: string): Promise<Lease | undefined> => {
  const leases = await use<Lease[]>('Looked up the lease', 'list_leases', { clusterId, today: day(0) });
  return leases.find(({ tenants }) => tenants.some((tenant) => tenant.name.startsWith(name)));
};

const week: Script = async (use, { day }) => {
  const { homes } = await use<Home>('Looked at everything that’s open', 'get_home', { today: day(0) });
  const needs = homes.flatMap((home) => home.needs.map((need) => ({ ...need, at: home.nickname })));
  const first = needs.slice(0, 4).map(({ at, title }) => `• ${at}: ${title}`);
  const rest = needs.length - first.length;
  return done(
    inLines(`${needs.length} things. These come first:`, ...first, rest > 0 && `The other ${rest} can wait.`),
    '/',
    'See your street',
  );
};

const SATURDAY = 6;
const SUNDAY = 0;

/** In two days, or on Monday when that's a weekend. */
function nextVisit(day: Stage['day']): string {
  const isWeekend = (date: string) => [SATURDAY, SUNDAY].includes(new Date(date).getUTCDay());
  return [2, 3, 4].map(day).find((date) => !isWeekend(date)) ?? day(2);
}

const USUAL_LIMIT = '200.00';

const sink: Script = async (use, stage) => {
  const { clusterId, day } = stage;
  const visit = nextVisit(day);
  const repairs = await use<Repair[]>('Read Priya’s report and photo', 'list_repairs', { clusterId });
  const leak = repairs.find(({ title, status }) => title.includes('sink') && status === 'new');
  if (!leak) return done(ALREADY, '/repairs', 'See your repairs');
  const vendors = await use<Vendor[]>('Found the plumber you use', 'list_vendors', { clusterId });
  const plumber = vendors.find(({ trade }) => trade === 'Plumber');
  if (!plumber) return done('Who’s your plumber? Add them first.', '/repairs#people', 'Add someone');
  const { repairs: rule } = await use<HouseRules>('Checked your house rules', 'get_house_rules', {
    clusterId,
  });
  const booking = await use<{ houseRule?: string } & Partial<Parked>>('Booked the plumber', 'book_repair', {
    repairId: leak.id,
    vendorId: plumber.id,
    scheduledOn: visit,
    arrival: 'between 1 and 4',
    quote: rule?.limit ?? USUAL_LIMIT,
  });
  if (booking.approvalId) {
    return {
      says: `May I have ${plumber.name} come on ${spokenDay(visit)}? Your house rules don’t cover it, so I’m asking.`,
      next: { to: `/approvals/${booking.approvalId}`, label: 'Look and answer' },
      isWaiting: true,
    };
  }
  const lease = await leaseOf(use, stage, 'Priya');
  if (!lease) return done('It’s on the calendar.', `/repairs/${leak.id}`, 'See the repair');
  return askToSend(
    use,
    {
      leaseId: lease.id,
      subject: 'Your kitchen sink',
      body: `Hi Priya,\n\nThank you for telling me about the sink, and for the photo.\n\n${plumber.name} comes on ${spokenDay(visit)}, between 1 and 4. You don’t have to be there. If that doesn’t work, tell me a day that does.\n\nUntil then, please keep the bucket under it and use the faucet as little as you can.\n\nThank you,\nSam`,
    },
    `${plumber.name} is down for ${spokenDay(visit)}, for ${dollars(rule?.limit ?? USUAL_LIMIT)} at most. Your house rules allow that, so I didn’t ask. Call them to confirm: I can’t phone anyone. The note to Priya is in my own words, so that one needs your yes.`,
  );
};

const bank: Script = async (use, { clusterId, day }) => {
  const list = () =>
    use<BankLineList>('Compared each line with your leases, bills, and expenses', 'list_bank_lines', {
      clusterId,
      today: day(0),
    });
  const { lines } = await list();
  const sure = lines.flatMap(({ id: lineId, suggestion }) => {
    if (!suggestion?.isSure) return [];
    const { isSure: _, ...answer } = suggestion;
    return [{ lineId, ...answer }];
  });
  if (sure.length === 0) return done(ALREADY, '/rent/bank', 'See the bank lines');
  await use(`Put ${sure.length} lines in the books`, 'settle_bank_lines', { clusterId, decisions: sure });
  const properties = await use<PropertyWithOwners[]>('Looked up your rentals', 'list_properties', {
    clusterId,
  });
  const asks = lines.flatMap(({ suggestion, description, amount }) => {
    if (suggestion?.isSure) return [];
    const line = `• ${description}, ${dollars(amount.replace('-', ''))}`;
    if (suggestion?.as !== 'expense') return [`${line}: yours, or for a rental?`];
    const at = properties.find(({ id }) => id === suggestion.propertyId)?.nickname ?? 'all rentals';
    return [`${line}: ${CATEGORIES[suggestion.category].label.toLowerCase()} for ${at}, like last time?`];
  });
  return done(
    [
      `${sure.length} of ${lines.length} were clear, so they’re in the books. For the rest, I’d like your word:`,
      ...asks,
    ].join('\n'),
    '/rent/bank',
    'Answer on the bank page',
  );
};

const receipt: Script = async (use, { clusterId, day }) => {
  const files = await use<ListedFile[]>('Found one receipt nobody filed', 'list_files', {
    clusterId,
    isUnfiled: true,
  });
  const loose = files.find(({ kind }) => kind === 'receipt');
  if (!loose) return done(ALREADY, '/expenses', 'See your expenses');
  const properties = await use<PropertyWithOwners[]>('Checked which rental has a Unit C', 'list_properties', {
    clusterId,
  });
  const fourplex = properties.find(({ units }) => units.length > 0);
  const { id: expenseId } = await use('Recorded what it says', 'create_expense', {
    clusterId,
    propertyId: fourplex?.id,
    spentOn: day(-1),
    description: 'Paint and rollers for Unit C',
    ...PAINT,
  });
  await use('Attached the receipt', 'update_file', { fileId: loose.id, expenseId });
  return done(
    `Filed: ${dollars(PAINT.amount)} at ${PAINT.vendor}, for Unit C. It counts as a repair, because it only freshens up what was there.`,
    '/expenses',
    'See it in your expenses',
  );
};

const WINDOW = { what: 'Cracked bedroom window', amount: '165.00' };

const deposit: Script = async (use, stage) => {
  const lease = await leaseOf(use, stage, 'Tom');
  const rule = STATE_RULES.TX?.deposit;
  if (!lease || !rule || lease.movedOutOn === null) return done(ALREADY, '/rent', 'See your leases');
  const { messages, deposit: held } = await use<LeaseDetail>(
    'Compared the move-in and move-out photos',
    'get_lease',
    { leaseId: lease.id, today: stage.day(0) },
  );
  if (messages.some(({ subject }) => subject === 'Your deposit')) {
    return done(ALREADY, `/leases/${lease.id}`, 'See the lease');
  }
  const back = dollars((Number(held) - Number(WINDOW.amount)).toFixed(2));
  const due = lease.deadlines.find(({ kind }) => kind === 'deposit')?.due ?? stage.day(rule.days);
  return askToSend(
    use,
    {
      leaseId: lease.id,
      subject: 'Your deposit',
      body: `Hi Tom,\n\nThank you for leaving Unit C in good shape.\n\nI’m returning ${back} of your ${dollars(held)} deposit.\n\nI kept:\n- ${WINDOW.what}: ${dollars(WINDOW.amount)}\n\nThe photos from the day you moved in and the day you left are attached to your lease, and I’m happy to send them. Where should I mail the check?\n\nThank you,\nSam`,
    },
    `Texas gives you ${rule.days} days, so until ${spokenDay(due)} (${rule.cite}). The rooms match the move-in photos, except for the bedroom window, which is cracked now. I wrote Tom a letter that returns ${back} and lists the window. Change the amount if your repair quote is different. Want his name under the photos first? On the lease, “See the rooms” sends him both days side by side, and he signs on his phone.`,
  );
};

const proof: Script = async (use, stage) => {
  const lease = await leaseOf(use, stage, 'Marcus');
  if (!lease) return done(ALREADY, '/rent', 'See your leases');
  const { proof: records, gaps } = await use<{ proof: Proof; gaps: ProofGap[] }>(
    'Went through everything about Marcus',
    'get_proof',
    { leaseId: lease.id, about: 'rent', today: stage.day(0) },
  );
  const { unpaidCents, unpaidSince, late } = records.history;
  const before = late.filter(({ paidOn }) => paidOn !== null);
  const open =
    unpaidSince === null
      ? 'nothing anymore'
      : `${dollars(fromCents(unpaidCents))} of rent, since ${spokenDay(unpaidSince)}`;
  const asked = [
    `• What he owes: ${open}.`,
    `• Whether he was late before: ${before.map(({ daysLate, dueOn }) => `${daysLate} days, for the rent of ${spokenDay(dueOn)}`).join(', and ') || 'never, as far as your books know'}.`,
    '• When and how he got your notice.',
  ];
  return done(
    inLines(
      'Three things, and your records answer them:',
      ...asked,
      gaps.length > 0 && 'Before you go to court:',
      ...gaps.map(({ text }) => `• ${text}`),
      'Then one tap makes one PDF of all of it. I’m not a lawyer, so show it to one if you can.',
    ),
    `/leases/${lease.id}/proof`,
    'See the proof folder',
  );
};

const DAYS_UNTIL_MIA = 12;

const moveIn: Script = async (use, stage) => {
  if (await leaseOf(use, stage, 'Mia')) return done(ALREADY, '/rent', 'See your leases');
  const { clusterId, day } = stage;
  const homes = await use<PropertyWithOwners[]>('Looked up Unit C', 'list_properties', { clusterId });
  const home = homes.find(({ units }) => units.some(({ name }) => name === 'C'));
  const unit = home?.units.find(({ name }) => name === 'C');
  if (!home || !unit) return done(ALREADY, '/properties', 'See your properties');
  const startsOn = day(DAYS_UNTIL_MIA);
  const { id: leaseId } = await use('Added the lease, with the rent from your ad', 'create_lease', {
    propertyId: home.id,
    unitId: unit.id,
    tenants: [{ name: 'Mia Torres', email: 'mia@example.com', phone: '(512) 555-0143' }],
    startsOn,
    endsOn: daysAfter(monthsAfter(startsOn, 12), -1),
    rent: '1525.00',
    deposit: '1525.00',
    today: day(0),
  });
  const { moveIn: steps } = await use<LeaseDetail>('Looked at what’s left', 'get_lease', {
    leaseId,
    today: day(0),
  });
  return done(
    `Mia moves in on ${spokenDay(startsOn)}. Before that, ${plural(steps.length, 'thing')} are left, all on one list. Start with the lease: I can fill it in, and you both sign on a screen. Tell me when something is done, such as “the locks are changed”, and I’ll tick it off. Mia only has two things to look at: the lease, and the photos of each room.`,
    `/leases/${leaseId}`,
    'See the list',
  );
};

const BETTER_AD =
  'Upstairs two bedroom, one bath, with a new range and blinds. The living room gets the morning sun, and downtown Round Rock is a short walk away. One covered parking spot comes with it.';

const listing: Script = async (use, { clusterId }) => {
  const listings = await use<ListingDetail[]>('Read the draft', 'list_listings', { clusterId });
  const draft = listings.find(({ status }) => status === 'draft');
  if (!draft?.description?.includes('young family')) return done(ALREADY, '/listings', 'See your listings');
  await use('Checked the wording against fair housing rules', 'check_wording', { text: draft.description });
  await use('Rewrote one sentence, and added what renters ask about', 'update_listing', {
    listingId: draft.id,
    description: BETTER_AD,
    pets: 'Cats and small dogs are fine',
    contact: 'Text Sam at (512) 555-0100',
  });
  await use('Put the words and photos in order for Zillow', 'get_posting_package', { listingId: draft.id });
  return done(
    'It’s ready. I took out “perfect for a young family”: an ad is about the place, not about who should live there. If you say so, I can fill in the form on Zillow with you, and you press the last button.',
    `/listings/${draft.id}`,
    'See how it reads',
  );
};

const applied: Script = async (use, { clusterId }) => {
  const all = await use<Application[]>('Looked at who applied, first in line first', 'list_applications', {
    clusterId,
  });
  const here = all.filter(({ place, status }) => place.includes('Unit C') && status === 'waiting');
  const [first, ...others] = here.filter(({ finishedAt }) => finishedAt !== null);
  if (!first?.income || !first.answerBy) return done(ALREADY, '/listings', 'See your listings');
  await use('Read the first application', 'get_application', { applicationId: first.id });
  const names = applicantNames(first.applicants);
  const left = first.applicants.flatMap(({ checks }) => APPLICANT_CHECKS.filter((what) => !checks[what]));
  const open = here.filter(({ finishedAt }) => finishedAt === null);
  return done(
    inLines(
      `${names} is first in line. An answer is due by ${spokenDay(first.answerBy)}: after 7 days, Texas law takes it as a no.`,
      `• Income: ${wholeDollars(first.income)} a month, ${timesTheRent(first.income, first.terms.rent)} times the rent. You ask for 3.`,
      left.includes('landlord') && '• Left to do: talk to the landlord they have now.',
      left.includes('report') &&
        '• Left to do: read a screening report. The service asks them for their Social Security number itself, so you never see it.',
      others.length > 0 &&
        `Next in line: ${listOf(others.map(({ applicants }) => applicantNames(applicants)))}.`,
      open.length > 0 && `Not done yet: ${listOf(open.map(({ applicants }) => applicantNames(applicants)))}.`,
      'Whoever comes first and meets what you wrote down gets the home. That’s for you to say, not for me. Once you do, I write the email, and you approve it.',
    ),
    `/applications/${first.id}`,
    'Read it',
  );
};

const quote: Script = async (use, { clusterId }) => {
  const repairs = await use<Repair[]>('Found the quote', 'list_repairs', { clusterId });
  const heater = repairs.find(({ job }) => job === 'water_heater_new');
  if (!heater?.quote) return done(ALREADY, '/repairs', 'See your repairs');
  const { range, verdict } = await use<PriceAnswer>('Asked what landlords nearby paid', 'look_up_price', {
    job: 'water_heater_new',
    zip: '78626',
    quote: heater.quote,
  });
  const whole = (amount: string) => dollars(amount).replace('.00', '');
  if (!range || !verdict) {
    return done('Not enough landlords nearby have shared a price yet.', '/repairs', 'See your repairs');
  }
  const judged = {
    low: 'It’s low, so ask what it leaves out.',
    fair: 'Yes.',
    high: 'It’s high. Get another one.',
  }[verdict];
  return done(
    `${judged} They want ${whole(heater.quote)}. Most landlords around Georgetown paid ${whole(range.low)} to ${whole(range.high)} for a new one.`,
    `/repairs/${heater.id}`,
    'See the repair',
  );
};

const renewal: Script = async (use, stage) => {
  const lease = await leaseOf(use, stage, 'Dana');
  if (!lease?.endsOn) return done(ALREADY, '/rent', 'See your leases');
  const { messages } = await use<LeaseDetail>('Checked how they’ve paid', 'get_lease', {
    leaseId: lease.id,
    today: stage.day(0),
  });
  if (messages.some(({ subject }) => subject === 'Another year at Oakline?')) {
    return done(ALREADY, `/leases/${lease.id}`, 'See the lease');
  }
  return askToSend(
    use,
    {
      leaseId: lease.id,
      subject: 'Another year at Oakline?',
      body: `Hi Dana and Lee,\n\nYour lease ends on ${spokenDay(lease.endsOn)}, and I’d be glad if you stayed.\n\nI’d like to offer you another year at ${dollars('2395.00')} a month. That’s ${dollars('45.00')} more, mostly because the insurance went up.\n\nPlease let me know in the next two weeks whether that works for you.\n\nThank you,\nSam`,
    },
    'They’ve paid on time every month, so I wrote an offer to keep them, with a small raise that covers your higher insurance bill. Change the number if you want a different one.',
  );
};

const monday: Script = async (use, { day }) => {
  const report = await use<WeekReport>('Added up your week', 'get_report', { through: day(0) });
  if (report.email) return done(ALREADY, '/report', 'See your week');
  await use('Turned on the Monday email', 'set_report_email', { isOn: true });
  const { repairs, agents } = report;
  const open = openCount(reportSections(report, day(0)));
  const fixed = repairs.lines.filter(({ doneOn }) => doneOn !== null).length;
  return done(
    inLines(
      [moneyWords(report), managerWords(report)].filter(Boolean).join(' '),
      fixed > 0 && `• ${plural(fixed, 'repair')} done`,
      agents.count > 0 && `• ${plural(agents.count, 'thing')} I did for you`,
      open > 0 && `• ${plural(open, 'thing')} still open`,
      'I’ll email you this every Monday at 7. Outside the demo, that is: nothing leaves here.',
    ),
    '/report',
    'See your week',
  );
};

const year: Script = async (use, { day }) => {
  const review = await use<YearInReview>('Added up your year', 'get_year', { today: day(0) });
  const { total, handled, rent } = review;
  return done(
    inLines(
      `${plural(total, 'thing')} handled in ${review.year}: ${listOf(handled.map(handledWords))}.`,
      `${wholeDollars(rent)} in rent came in. A manager at ${MANAGER_PERCENT}% would have kept ${wholeDollars(managerCut(rent))} of it.`,
      'There’s a picture of your street with every light out. It has no names or addresses, so you can show it around.',
    ),
    '/year',
    'See the picture',
  );
};

const freeze: Script = async (use) => {
  const weather = await use<LocalWeather[]>('Checked the forecast for every rental', 'get_weather');
  const cold = weather.flatMap((area) => area.freeze ?? []).toSorted((a, b) => a.low - b.low)[0];
  const waiting = weather.flatMap(({ tenants }) => tenants).filter(({ toldAt }) => toldAt === null);
  const degrees = listOf([...new Set(weather.map(({ temperature }) => `${temperature}°`))]);
  const news = cold
    ? `Yes, ${freezeNight(cold)}, down to ${cold.low}°. ${plural(waiting.length, 'home')} still ${waiting.length === 1 ? 'has' : 'have'} to know.`
    : `Not in the next three days.${degrees && ` It’s ${degrees} out there now.`}`;
  return done(
    inLines(
      news,
      `${cold ? 'A message is ready for each of them' : 'When one comes, every tenant gets a message'}: how to keep the pipes from bursting, and where their own water shuts off.`,
      'You can email it or text it from your phone. An AI with a phone of its own can text it for you, once you say yes.',
    ),
    '/freeze',
    cold ? 'Tell everyone' : 'See how it works',
  );
};

const lowerFirst = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

const rules: Script = async (use, { clusterId }) => {
  const { reminderDays, repairs, tellsOfVisits, warnsOfFreeze, notes } = await use<HouseRules>(
    'Read your house rules',
    'get_house_rules',
    { clusterId },
  );
  const letters = [
    reminderDays !== null && reminderRuleWords(reminderDays),
    tellsOfVisits && VISIT_RULE_WORDS,
    warnsOfFreeze && FREEZE_RULE_WORDS,
  ].filter((words) => words !== false);
  return done(
    inLines(
      repairs
        ? `Without asking, I can go ahead with ${lowerFirst(repairRuleWords(repairs))}.`
        : 'Nothing but the bookkeeping. You haven’t written a rule for me yet.',
      letters.length > 0
        ? `ypuf itself writes to your tenants about: ${listOf(letters.map(lowerFirst))}.`
        : 'ypuf can also remind tenants about rent by itself, without me. That’s off for now.',
      notes && `And I keep in mind: “${notes}”`,
      'For anything else that spends money, writes to a tenant, or deletes something, I ask. ypuf holds me to it.',
    ),
    '/rules',
    'Change the rules',
  );
};

const SCRIPTS: Record<DemoAskId, Script> = {
  week,
  sink,
  bank,
  receipt,
  deposit,
  move_in: moveIn,
  proof,
  applied,
  listing,
  quote,
  renewal,
  county,
  taxes,
  monday,
  year,
  freeze,
  rules,
};

/** Plays the part of an AI. What it says is written here. What it does is real, and it can do no more than any AI. */
export async function answerAsk(stage: Stage, ask: DemoAskId): Promise<DemoAnswer> {
  const steps: DemoStep[] = [];
  const act = stage.agent();
  const use: Use = async (words, tool, input = {}) => {
    const result = await act(tool, input);
    steps.push({ tool, words });
    return result as never;
  };
  const answer = await SCRIPTS[ask](use, stage);
  return { steps, ...answer };
}
