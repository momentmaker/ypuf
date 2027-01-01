import { DAYS_DELETED_FILES_STAY } from '../../shared/records.ts';
import { FEWEST_LANDLORDS } from '../../shared/repairs.ts';
import { t } from '../../shared/translate.ts';
import { tx } from '../rich.tsx';
import { useSite } from '../site.tsx';
import { Mail, Part, PolicyPage } from './Policy.tsx';

/** Every line is something the code does. Change them together. */
export function PrivacyPage() {
  const site = useSite();
  const writesToStrangers = site !== null && !site.isDemo && (site.isOpen || site.isOpeningSoon);
  return (
    <PolicyPage title={t`Privacy`} next={{ to: '/terms', label: t`Read the terms` }}>
      {({ runBy, contactEmail, isDemo, readsReceipts, looksUpRents }) => (
        <>
          <Part title={t`The short version`}>
            <p>{tx`${runBy} runs ${location.host}. That’s who “we” is here.`}</p>
            <ul>
              <li>{t`We don’t sell what you put in, show ads, or track you.`}</li>
              <li>{t`Your records are yours. Take all of them with you, or delete them, whenever you like.`}</li>
              <li>{t`Other people see them only if you invite them. An AI sees them only if you say so.`}</li>
            </ul>
          </Part>
          {isDemo && (
            <Part title={t`In this demo`}>
              <p>{t`The rentals are made up, and you don’t tell us who you are. What you do here is deleted about a day later, and no email goes out. Please don’t put in anything real.`}</p>
            </Part>
          )}
          <Part title={t`What we keep`}>
            <ul>
              <li>{tx`${<strong>{t`Your email address.`}</strong>} It’s how you sign in.`}</li>
              <li>
                {tx`${<strong>{t`What you put in:`}</strong>} properties, owners, tenants, leases, rent, bank lines, expenses, repairs, photos, and papers. That includes what your AI adds for you.`}
              </li>
              <li>
                {tx`${<strong>{t`A log of changes:`}</strong>} who changed what, when, and what it said before. For what your AI changes, we keep all of it for 90 days, so that you can undo it.`}
              </li>
              <li>
                {tx`${<strong>{t`Your sign-ins:`}</strong>} the network address and kind of browser. A sign-in ends when you sign out, or a week or so after you last came by, and we delete this within about an hour of that. To stop people from guessing codes, we also count tries from each network address, for a day.`}
              </li>
              <li>
                {tx`${<strong>{t`Technical logs:`}</strong>} which pages were asked for, from which network address, and what went wrong. They’re gone after 7 days.`}
              </li>
            </ul>
            <p>{t`The only cookies are the ones that keep you signed in. Your browser also remembers small things for itself, such as your language and day or night colors. With no signal, receipts you take wait on your device until they’re sent.`}</p>
          </Part>
          <Part title={t`If you rent your home`}>
            <p>{t`Your landlord may use ypuf to keep your name, how to reach you, your lease, what you’ve paid, and photos of your home. They decide what goes in, so ask them first if you want to see it, fix it, or have it deleted. If that goes nowhere, write to us.`}</p>
            <p>{t`When you scan the sticker in your home and report a repair, your landlord gets what you write and the photos you add. You don’t need an account, and you can leave your name out.`}</p>
            <p>{t`Anyone who scans that sticker, or has its link, can read what your landlord put on it, such as the Wi-Fi password. Your name isn’t there, unless they typed it in.`}</p>
            <p>{t`When you sign a paper from a link, we keep your name, your signature, what you add to it, the time, your network address, and the kind of browser, because that shows later that it was you. It’s all on the last page of the signed PDF, and everyone who signed gets a copy. If you only open the link, none of that is saved. If you say no, your landlord can read why.`}</p>
            <p>{t`When you apply for a home from the sign in its yard, whoever rents it out gets what you write, with the time, your network address, and the kind of browser. The people who help them run their rentals can read it, too, and so can their AI, if they use one. Please leave out your Social Security number: ypuf has no place for it. If you apply with somebody else, they don’t see what you wrote. Your link shows your application for 90 days. ypuf deletes it 2 years after the answer, because that’s how long you both may need to show what was decided and why.`}</p>
          </Part>
          <Part title={t`Who else sees it`}>
            <ul>
              <li>
                {tx`${<strong>{t`Cloudflare`}</strong>} runs our servers and stores everything, in the United States.`}
              </li>
              <li>
                {tx`${<strong>{t`Resend`}</strong>} delivers our emails: sign-in codes, invitations, your Monday report, the reminders people ask for, what a tenant reports that can’t wait, what you send to tenants, papers to sign with the signed copies, and what goes back and forth about an application. If it can’t, Cloudflare does.`}
              </li>
              <li>
                {tx`${<strong>{t`Apple, Google, Mozilla, or Microsoft,`}</strong>} whichever makes your browser, if you turn on notifications there. They carry each one to your phone or computer. It’s locked on the way, so they can’t read it. It’s off until you turn it on, and then we keep the address that your browser gives us for it.`}
              </li>
              <li>
                {tx`${<strong>{t`The National Weather Service`}</strong>} gives us the forecast. We ask about the area around your rentals, by the first three digits of the ZIP code. Never an address or a name.`}
              </li>
              <li>
                {tx`${<strong>{t`People you invite.`}</strong>} You choose what they can do, and you can take it back.`}
              </li>
              <li>
                {tx`${<strong>{t`Your AI,`}</strong>} once you connect it. What it reads goes to the company that makes it, and their privacy policy covers it from there. Settings cuts it off at once.`}
              </li>
              {readsReceipts && (
                <li>
                  {tx`${<strong>{t`Anthropic,`}</strong>} if you let ypuf read receipts and labels, or someone you share your rentals with does. Its AI, Claude, gets a copy of each receipt in the mailbox, each photo of a label for the house book, and today’s date. A photo goes without where it was taken. Anthropic may not train on it, and usually deletes it within 30 days. It’s off until one of you turns it on. If you say no, the ones you add are never sent. A signed lease is different: it goes there whole, with everything that’s in it, and only when somebody picks one and asks ypuf to read it.`}
                </li>
              )}
              {looksUpRents && (
                <li>
                  {tx`${<strong>{t`RentCast,`}</strong>} when you tap to see what others ask for rent nearby. It gets the address of that rental, the kind of home, the rooms, and the size. Never your name or your tenants’, and never by itself.`}
                </li>
              )}
              <li>{tx`${<strong>{t`Your own storage,`}</strong>} if you set up backups.`}</li>
              <li>
                {tx`${<strong>{t`Other landlords, without your name,`}</strong>} if you turn on price sharing. What your finished repairs cost then counts toward a range for the area. A range needs at least ${FEWEST_LANDLORDS} landlords besides the one who asks. It’s off until you turn it on.`}
              </li>
            </ul>
            <p>{t`We can open the database, because someone has to keep it running. We only look at your records to help when you ask, to fix something that’s broken, or to stop abuse. If the law makes us hand something over, we’ll tell you first unless we’re not allowed to.`}</p>
          </Part>
          <Part title={t`Looking up a property tax value`}>
            <p>{t`Anyone can check an address without an account. We hold it up against the county’s public records, which we load without the owners’ names. We don’t save the address you typed.`}</p>
            {writesToStrangers && (
              <p>{t`If you ask us to write when the new values are out, or when ypuf opens, we keep your email address, your language, and the homes you asked about until we’ve written. Then we delete them. Before that, the link in our first email takes you off the list, and if you never open it, your address is gone after 3 days. We don’t use it for anything else.`}</p>
            )}
          </Part>
          <Part title={t`How long we keep it`}>
            <p>{t`As long as you do. When you delete a record, or your whole account in Settings, it’s gone from ypuf right away. A photo or paper that you delete by itself waits under Deleted in Files for ${DAYS_DELETED_FILES_STAY} days, in case it was a mistake, unless you delete it there for good. A photo that your tenants are asked to sign for stays until that paper is signed, taken back, or out of time. Older versions of the database stay restorable for up to 30 days in case something breaks, and then they’re gone too.`}</p>
            <p>{t`If you added properties to a group that someone else runs, those stay with the group.`}</p>
          </Part>
          <Part title={t`Keeping it safe`}>
            <p>{t`Everything is encrypted on its way and where it’s stored. Sign-in codes work for 10 minutes, and your AI has to ask before it deletes something or lets anyone in. Nothing is perfectly safe, so if someone gets into your records, we’ll email you as soon as we know.`}</p>
          </Part>
          <Part title={t`Your say`}>
            <p>
              {t`You can see, fix, download, and delete your records in ypuf yourself. For anything else, or if you don’t have an account, write to`}{' '}
              <Mail to={contactEmail} />
              {t`. We’ll answer within 45 days, wherever you live, and we’ll never treat you worse for asking.`}
            </p>
            <p>{t`ypuf is for adults who rent out homes. If you’re under 18, please don’t make an account.`}</p>
          </Part>
          <Part title={t`If this changes`}>
            <p>{t`The date at the top changes with it. If it’s something that matters, we’ll email you before it takes effect.`}</p>
          </Part>
        </>
      )}
    </PolicyPage>
  );
}
