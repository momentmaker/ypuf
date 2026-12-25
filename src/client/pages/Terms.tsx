import { Link } from 'react-router';
import { t } from '../../shared/translate.ts';
import { tx } from '../rich.tsx';
import { Mail, Part, PolicyPage } from './Policy.tsx';

export function TermsPage() {
  return (
    <PolicyPage title={t`Terms`} next={{ to: '/privacy', label: t`Read about privacy` }}>
      {({ runBy, contactEmail, lawOf, sourceUrl, isDemo, readsReceipts }) => (
        <>
          <Part title={t`The deal`}>
            <p>
              {tx`${runBy} runs ${location.host}. That’s who “we” is here. These are the rules for using it, and by ${isDemo ? t`opening the demo` : t`signing in`} you agree to them.`}
            </p>
          </Part>
          <Part title={t`What ypuf is`}>
            <p>{t`A place to keep the records of your rentals, where your own AI can help. It doesn’t manage your rentals, hold or move your money, or file anything for you. You do those things, or decide who does.`}</p>
          </Part>
          <Part title={t`Not a lawyer or an accountant`}>
            <p>{t`ypuf shows deadlines, late fee limits, tax lines, property tax comparisons, and wording that may break fair housing rules. Those are there to help you look, and they can be wrong, incomplete, or out of date. They aren’t legal, tax, or financial advice. Check with the county, the IRS, or a professional before you rely on one. Meeting a deadline is up to you.`}</p>
            <p>{t`The papers that ypuf fills in, such as a lease or a notice, are templates. They are not a substitute for the advice of an attorney, so have one read them, or use your own. If you use them as they are, that’s your decision, and what comes of it is up to you.`}</p>
            <p>{t`When people sign a paper here, it’s between them. We pass it along and keep the signed copy. We aren’t part of it, and we don’t check who someone is, other than that the link went to their email address.`}</p>
          </Part>
          <Part title={t`Your account`}>
            <ul>
              <li>{t`You’re 18 or older, and the email address is yours.`}</li>
              <li>{t`Whoever can read your email can sign in, so keep it safe.`}</li>
              <li>{t`What the people you invite and the AI you connect do in your account counts as done by you. AIs make mistakes, so look before you say yes.`}</li>
              {readsReceipts && (
                <li>{t`What ypuf reads off a receipt can be wrong. Check it before you file it.`}</li>
              )}
            </ul>
          </Part>
          <Part title={t`Your records`}>
            <p>{tx`They’re yours. You let us store, copy, and show them only as far as running ypuf for you takes. Our ${<Link to="/privacy">{t`privacy page`}</Link>} says who sees what.`}</p>
            <p>{t`Put in only what you’re allowed to. Tell your tenants what the law says you have to, and treat what you know about them the way it says. Leave out Social Security numbers, card and bank login details, copies of IDs, and anything about someone’s health.`}</p>
          </Part>
          <Part title={t`Please don’t`}>
            <ul>
              <li>{t`Break the law with it, and that includes fair housing law.`}</li>
              <li>{t`Use it to harass, threaten, or spam anyone.`}</li>
              <li>{t`Try to get into records that aren’t yours, or put in files made to do harm.`}</li>
              <li>{t`Overload it, or make extra accounts to get around the limits.`}</li>
            </ul>
          </Part>
          <Part title={t`What it costs`}>
            <p>
              {t`Nothing, up to the number of properties and the storage that come with an account. If you need more, write to`}{' '}
              <Mail to={contactEmail} />
              {t`. If we ever charge for something, we’ll tell you the price first, and you won’t pay unless you say yes.`}
            </p>
            {sourceUrl && (
              <p>
                {tx`${<a href={sourceUrl}>{t`The code`}</a>} is open source, and its own license says what you may do with it. These terms are only about using this website.`}
              </p>
            )}
          </Part>
          <Part title={t`Leaving`}>
            <p>{t`Download everything and delete your account in Settings whenever you like. We may close an account that breaks these rules or puts other people at risk. If we ever shut this site down, or close yours for any other reason, you’ll get at least 30 days to download everything first.`}</p>
          </Part>
          <Part title={t`No guarantees`}>
            <p>{t`We work to keep ypuf right and running, but you get it as it is, without warranties of any kind, spoken or implied. That includes that it’s correct, always on, or right for what you need. Keep your own copy of anything you can’t afford to lose.`}</p>
          </Part>
          <Part title={t`If something goes wrong`}>
            <p>{t`As far as the law allows, we don’t owe you for lost profits, lost records, missed deadlines, fines, or other losses that follow from using ypuf or not being able to. The most we could owe you for everything together is what you paid us in the last 12 months, or $100, whichever is more.`}</p>
            <p>
              {tx`Write to us first, because most things can be settled by email.${lawOf && t` Otherwise, ${lawOf} law applies, and the courts there decide.`}`}
            </p>
          </Part>
          <Part title={t`If this changes`}>
            <p>{t`The date at the top changes with it. If it’s something that matters, we’ll email you before it takes effect. If you don’t agree, you can take your records and go. Staying means you agree.`}</p>
          </Part>
        </>
      )}
    </PolicyPage>
  );
}
