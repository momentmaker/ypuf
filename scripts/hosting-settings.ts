import { z } from 'zod';

const UNLIMITED = 'unlimited';
const ANYONE = 'anyone';

const limit = z
  .union([z.int().nonnegative(), z.literal(UNLIMITED)], `Use a whole number or "${UNLIMITED}"`)
  .transform(String);

const HostingSettings = z
  .strictObject({
    /** What Cloudflare calls the Worker and its database. The bucket is this with "-files" after it. */
    name: z
      .string()
      .regex(/^[a-z][a-z0-9-]{0,50}$/, 'Use lowercase letters, numbers, and dashes')
      .default('ypuf'),
    address: z
      .string()
      .transform((address) => address.replace(/\/$/, ''))
      .refine(
        (address) => address.startsWith('https://') && URL.parse(address)?.origin === address,
        'Use https:// and the domain, with nothing after it',
      ),
    databaseId: z.uuid('Use the uuid that "cf d1 create" printed'),
    /** A second database, for what appraisal districts say about homes. Leave it out to go without property tax. */
    countiesDatabaseId: z.uuid('Use the uuid that "cf d1 create" printed').nullable().default(null),
    emailFrom: z.email('Use an email address'),
    /** Who may make an account. Whoever they invite may come in too. */
    people: z
      .union([z.literal(ANYONE), z.array(z.email()).min(1)], `Use a list of email addresses, or "${ANYONE}"`)
      .transform((people) => (people === ANYONE ? people : people.join(', '))),
    /** Shows the front page to strangers, who can ask to hear when you change `people` to "anyone". That sends the email. */
    isOpeningSoon: z
      .boolean()
      .default(false)
      .transform((isOpeningSoon) => (isOpeningSoon ? 'on' : '')),
    /** Shown to people who reach a limit. Empty when nobody will. */
    contactEmail: z.union([z.literal(''), z.email()], 'Use an email address, or leave it empty').default(''),
    /** Where receipts can be emailed. Empty when email isn't set up to come in. */
    inboxDomain: z
      .union([
        z.literal(''),
        z
          .string()
          .regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, 'Use a domain such as example.com, or leave it empty'),
      ])
      .default(''),
    /** Where anyone can read this install's code. The landing page only calls ypuf open source when this is set. */
    sourceUrl: z
      .union([z.literal(''), z.url({ protocol: /^https$/ })], 'Use an https:// address, or leave it empty')
      .default(''),
    /** The person or company behind this install. Setting it adds a privacy policy and terms, which name them. */
    runBy: z.string().trim().default(''),
    /** The state whose law the terms follow. */
    lawOf: z.string().trim().default(''),
    /** The cloud region closest to the database. Without it, ypuf runs near each visitor and every query travels. */
    runNear: z
      .union([
        z.literal(''),
        z
          .string()
          .regex(/^(aws|gcp|azure):[a-z0-9-]+$/, 'Use a region such as aws:us-east-1, or leave it empty'),
      ])
      .default(''),
    /** For showing ypuf to people. Anyone gets made-up rentals for a day, and nobody can keep an account. */
    isDemo: z
      .boolean()
      .default(false)
      .transform((isDemo) => (isDemo ? 'on' : '')),
    propertyLimit: limit.default(UNLIMITED),
    storageLimitMb: limit.default(UNLIMITED),
    /** Shared by everyone's automatic backups. Cloudflare's free plan allows 50 requests to other sites at a time. */
    backupRequestsPerHour: limit.default('40'),
    /** For each person. Only counts once there is an ANTHROPIC_API_KEY, which pays for them. */
    receiptReadsPerMonth: limit.default('100'),
    /**
     * For everyone together, in any 31 days. Only counts once there is a RENTCAST_API_KEY. RentCast's free plan has 50 a
     * month and charges for each one after that.
     */
    rentLookupsPerMonth: limit.default('45'),
  })
  .refine(({ runBy, contactEmail }) => runBy === '' || contactEmail !== '', {
    path: ['contactEmail'],
    message: 'Fill this in too: the privacy policy and the terms tell people to write there',
  })
  .refine(({ isOpeningSoon, people }) => isOpeningSoon === '' || people !== ANYONE, {
    path: ['isOpeningSoon'],
    message: 'Take this out: anyone may already make an account',
  });

/** What one install of ypuf needs to know about itself. */
export type Hosting = z.output<typeof HostingSettings>;

export function parseHosting(text: string, file = 'hosting.json'): Hosting {
  const parsed = HostingSettings.safeParse(parseJson(text, file));
  if (!parsed.success) throw new Error(`${file} needs a fix:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

function parseJson(text: string, file: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${file} is not valid JSON`, { cause: error });
  }
}
