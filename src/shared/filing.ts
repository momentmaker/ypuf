import type { CountyId } from './taxes.ts';
import { t } from './translate.ts';

interface FilingStep {
  title: string;
  text: string;
  link?: { label: string; url: string };
}

export interface FilingGuide {
  mail: readonly string[];
  phone: string;
  steps: readonly FilingStep[];
}

/** Read on the districts' own pages on December 24, 2026. They change every spring, so check them again in April. */
export const FILING: Record<CountyId, FilingGuide> = {
  travis: {
    mail: ['Travis Central Appraisal District', 'PO Box 149012', 'Austin TX 78714'],
    phone: '512-834-9317',
    steps: [
      {
        title: t`File it online, which is the easiest`,
        text: t`Sign in with the owner ID and PIN printed on your notice, then start a protest. Choose the reason about being unequal compared with other properties, because they only talk about the reasons you give.`,
        link: { label: t`E-file with Travis`, url: 'https://traviscad.org/efile' },
      },
      {
        title: t`Or send the packet`,
        text: t`Sign the first page. Mail it to PO Box 149012, Austin TX 78714, or take it to 850 East Anderson Lane, Austin TX 78752. Get it postmarked by the deadline, and keep a copy.`,
        link: { label: t`How protests work in Travis`, url: 'https://traviscad.org/protests' },
      },
      {
        title: t`Add the packet as your evidence`,
        text: t`Upload it where you filed, or send it along with the first page. They look at it before they make an offer.`,
      },
      {
        title: t`Talk to an appraiser by phone or video`,
        text: t`You get one informal meeting for each property. Pick a time online or get in line for the day. An offer usually comes within 10 business days, and you can say yes or no to it.`,
        link: { label: t`Informal meetings`, url: 'https://traviscad.org/informals' },
      },
      {
        title: t`No deal? Go to the hearing`,
        text: t`A letter with the date comes at least 15 days before. You can go by phone or video, send a sworn statement, or ask to come in person with 5 copies of the packet. If you don’t show up, the protest is dismissed.`,
        link: { label: t`Hearings in Travis`, url: 'https://traviscad.org/arbhearings' },
      },
    ],
  },
  williamson: {
    mail: ['Williamson Central Appraisal District', '625 FM 1460', 'Georgetown TX 78626-8050'],
    phone: '512-930-3787',
    steps: [
      {
        title: t`File it online, which is the easiest`,
        text: t`Make a login, then add your home with the Online Protest Passcode on this year’s notice. Choose the reason about being unequal compared with other properties, because they only talk about the reasons you give. The site closes at 11:59 PM on the May deadline.`,
        link: { label: t`File online with Williamson`, url: 'https://onlineappeals.wcad.org/User/Login' },
      },
      {
        title: t`Or send the packet`,
        text: t`Sign the first page. Mail or take it to 625 FM 1460, Georgetown TX 78626. It has to be postmarked by the deadline, and dropping it in a mailbox doesn’t promise that, so ask at the counter.`,
        link: {
          label: t`How protests work in Williamson`,
          url: 'https://www.wcad.org/online-protest-filing/',
        },
      },
      {
        title: t`Look for an offer`,
        text: t`If you filed online, one may show up right away. Saying yes settles this year. Saying no gets you a hearing.`,
      },
      {
        title: t`Ask for their evidence`,
        text: t`Do it at least 14 days before the hearing. The packet asks for it too.`,
        link: {
          label: t`Ask for it on their forms page`,
          url: 'https://www.wcad.org/forms-and-applications/',
        },
      },
      {
        title: t`Go to the hearing, with the packet on paper`,
        text: t`The talk with their staff and the hearing are on the same day, about 15 minutes each. They won’t look at evidence on a phone or a laptop. If you don’t show up, you may lose the right to a hearing.`,
      },
    ],
  },
};
