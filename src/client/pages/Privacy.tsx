import { FEWEST_LANDLORDS } from '../../shared/repairs.ts';
import { useSite } from '../site.tsx';
import { Mail, Part, PolicyPage } from './Policy.tsx';

/** Every line is something the code does. Change them together. */
export function PrivacyPage() {
  const site = useSite();
  const writesToStrangers = site !== null && !site.isDemo && (site.isOpen || site.isOpeningSoon);
  return (
    <PolicyPage title="Privacy" next={{ to: '/terms', label: 'Read the terms' }}>
      {({ runBy, contactEmail, isDemo }) => (
        <>
          <Part title="The short version">
            <p>
              {runBy} runs {location.host}. That’s who “we” is here.
            </p>
            <ul>
              <li>We don’t sell what you put in, show ads, or track you.</li>
              <li>Your records are yours. Take all of them with you, or delete them, whenever you like.</li>
              <li>Other people see them only if you invite them. An AI sees them only if you connect it.</li>
            </ul>
          </Part>
          {isDemo && (
            <Part title="In this demo">
              <p>
                The rentals are made up, and you don’t tell us who you are. What you do here is deleted about
                a day later, and no email goes out. Please don’t put in anything real.
              </p>
            </Part>
          )}
          <Part title="What we keep">
            <ul>
              <li>
                <strong>Your email address.</strong> It’s how you sign in.
              </li>
              <li>
                <strong>What you put in:</strong> properties, owners, tenants, leases, rent, bank lines,
                expenses, repairs, photos, and papers. That includes what your AI adds for you.
              </li>
              <li>
                <strong>A log of changes:</strong> who changed what, when, and what it said before.
              </li>
              <li>
                <strong>Your sign-ins:</strong> the network address and kind of browser. A sign-in ends when
                you sign out, or a week or so after you last came by, and we delete this within about an hour
                of that. To stop people from guessing codes, we also count tries from each network address,
                for a day.
              </li>
              <li>
                <strong>Technical logs:</strong> which pages were asked for, from which network address, and
                what went wrong. They’re gone after 7 days.
              </li>
            </ul>
            <p>
              The only cookies are the ones that keep you signed in. Your browser also remembers small things
              for itself, such as day or night colors.
            </p>
          </Part>
          <Part title="If you rent your home">
            <p>
              Your landlord may use ypuf to keep your name, how to reach you, your lease, what you’ve paid,
              and photos of your home. They decide what goes in, so ask them first if you want to see it, fix
              it, or have it deleted. If that goes nowhere, write to us.
            </p>
            <p>
              When you scan the sticker in your home and report a repair, your landlord gets what you write
              and the photos you add. You don’t need an account, and you can leave your name out.
            </p>
            <p>
              Anyone who scans that sticker, or has its link, can read what your landlord put on it, such as
              the Wi-Fi password. Your name isn’t there, unless they typed it in.
            </p>
          </Part>
          <Part title="Who else sees it">
            <ul>
              <li>
                <strong>Cloudflare</strong> runs our servers and stores everything, in the United States.
              </li>
              <li>
                <strong>Resend</strong> delivers our emails: sign-in codes, invitations, your Monday report,
                the reminders people ask for, and what you send to tenants. If it can’t, Cloudflare does.
              </li>
              <li>
                <strong>The National Weather Service</strong> gives us the forecast. We ask about the area
                around your rentals, by the first three digits of the ZIP code. Never an address or a name.
              </li>
              <li>
                <strong>People you invite.</strong> You choose what they can do, and you can take it back.
              </li>
              <li>
                <strong>Your AI,</strong> once you connect it. What it reads goes to the company that makes
                it, and their privacy policy covers it from there. Settings cuts it off at once.
              </li>
              <li>
                <strong>Your own storage,</strong> if you set up backups.
              </li>
              <li>
                <strong>Other landlords, without your name,</strong> if you turn on price sharing. What your
                finished repairs cost then counts toward a range for the area. A range needs at least{' '}
                {FEWEST_LANDLORDS} landlords besides the one who asks. It’s off until you turn it on.
              </li>
            </ul>
            <p>
              We can open the database, because someone has to keep it running. We only look at your records
              to help when you ask, to fix something that’s broken, or to stop abuse. If the law makes us hand
              something over, we’ll tell you first unless we’re not allowed to.
            </p>
          </Part>
          <Part title="Looking up a property tax value">
            <p>
              Anyone can check an address without an account. We hold it up against the county’s public
              records, which we load without the owners’ names. We don’t save the address you typed.
            </p>
            {writesToStrangers && (
              <p>
                If you ask us to write when the new values are out, or when ypuf opens, we keep your email
                address and the homes you asked about until we’ve written. Then we delete them. Before that,
                the link in our first email takes you off the list, and if you never open it, your address is
                gone after 3 days. We don’t use it for anything else.
              </p>
            )}
          </Part>
          <Part title="How long we keep it">
            <p>
              As long as you do. When you delete a record, or your whole account in Settings, it’s gone from
              ypuf right away. Older versions of the database stay restorable for up to 30 days in case
              something breaks, and then they’re gone too.
            </p>
            <p>If you added properties to a group that someone else runs, those stay with the group.</p>
          </Part>
          <Part title="Keeping it safe">
            <p>
              Everything is encrypted on its way and where it’s stored. Sign-in codes work for 10 minutes, and
              your AI has to ask before it deletes something or lets anyone in. Nothing is perfectly safe, so
              if someone gets into your records, we’ll email you as soon as we know.
            </p>
          </Part>
          <Part title="Your say">
            <p>
              You can see, fix, download, and delete your records in ypuf yourself. For anything else, or if
              you don’t have an account, write to <Mail to={contactEmail} />. We’ll answer within 45 days,
              wherever you live, and we’ll never treat you worse for asking.
            </p>
            <p>ypuf is for adults who rent out homes. If you’re under 18, please don’t make an account.</p>
          </Part>
          <Part title="If this changes">
            <p>
              The date at the top changes with it. If it’s something that matters, we’ll email you before it
              takes effect.
            </p>
          </Part>
        </>
      )}
    </PolicyPage>
  );
}
