import { Link } from 'react-router';
import { dayName, dayOf, listOf, localDate } from '../../shared/format.ts';
import { plural, t } from '../../shared/translate.ts';
import {
  type Freeze,
  freezeNight,
  freezeSpan,
  type LocalWeather,
  type ToWarn,
} from '../../shared/weather.ts';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { tx } from '../rich.tsx';
import { SayToAi } from '../ui/CopyText.tsx';
import { Problem } from '../ui/Field.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { TextThem } from '../ui/TextThem.tsx';
import { Failed } from './Failed.tsx';

/** Rentals in different areas get a slightly different forecast. The coldest one speaks for all of them. */
function coldest(weather: LocalWeather[]): Freeze | undefined {
  return weather.flatMap(({ freeze }) => freeze ?? []).toSorted((a, b) => a.low - b.low)[0];
}

export function FreezePage() {
  const { data: weather, error, reload } = useRead('get_weather');
  if (error && !weather) return <Failed error={error} onRetry={reload} />;
  const freeze = coldest(weather ?? []);
  if (!freeze) {
    return (
      <Page title={t`Hard freezes`} back={{ to: '/', label: t`Home` }}>
        {weather && <NoFreeze isKnown={weather.length > 0} />}
      </Page>
    );
  }
  return (
    <Page
      title={t`Hard freeze ${freezeNight(freeze)}`}
      subtitle={t`Down to ${freeze.low}°, ${freezeSpan(freeze)}`}
      back={{ to: '/', label: t`Home` }}
    >
      <Warn tenants={weather?.flatMap(({ tenants }) => tenants) ?? []} />
      <Section title={t`Before it gets here`}>
        <ul className="freeze-steps">
          <li>{t`Empty places freeze first. Leave the heat on, or turn off the water and open the taps.`}</li>
          <li>{t`Cover outdoor faucets, and take the hoses off.`}</li>
          <li>{tx`Check that ${<Link to="/properties">{t`every sticker`}</Link>} says where the water shuts off.`}</li>
        </ul>
        <SayToAi
          text={t`A hard freeze is coming. Check ypuf for who still has to know, and text each of them what ypuf wrote. Email them if you can’t text.`}
        >{t`Or have your AI tell everyone:`}</SayToAi>
        <p className="soft after">{tx`It asks you first. Unless ${<Link to="/by-itself">{t`a house rule`}</Link>} says it can go ahead.`}</p>
      </Section>
    </Page>
  );
}

function NoFreeze({ isKnown }: { isKnown: boolean }) {
  return (
    <>
      <p className="nothing">
        {isKnown
          ? t`None in the next three days.`
          : t`There’s no forecast for your rentals right now. We’ll try again soon.`}
      </p>
      <p className="lead">{t`We look every hour. When it’s going to be 28° or colder for four hours or more, you’ll see it on your street, and a message to every tenant is ready to go: how to keep the pipes from bursting, and where their own water shuts off.`}</p>
      <p className="after">
        <Link to="/by-itself">{t`Let your AI send it without asking`}</Link>
      </p>
    </>
  );
}

const canEmail = ({ tenants }: ToWarn) => tenants.some(({ email }) => email !== null);

/** Writes the message and sends it. The words are the ones on the screen. */
async function send(leaseId: string, by: 'send_message' | 'text_message'): Promise<void> {
  const { id: messageId } = await op<{ id: string }>('draft_usual_message', {
    leaseId,
    about: { kind: 'freeze' },
  });
  await op(by, { messageId });
}

function Warn({ tenants }: { tenants: ToWarn[] }) {
  const waiting = tenants.filter(({ toldAt }) => toldAt === null);
  const reachable = waiting.filter(canEmail);
  const emailAll = useAction(async () => {
    for (const { leaseId } of reachable) await send(leaseId, 'send_message');
  });
  return (
    <Section
      title={waiting.length > 0 ? t`${plural(waiting.length, 'home')} to tell` : t`Everyone knows`}
      action={
        reachable.length > 1 && (
          <button type="button" className="button" disabled={emailAll.isBusy} onClick={() => emailAll.run()}>
            {emailAll.isBusy ? t`Sending…` : t`Email all ${reachable.length}`}
          </button>
        )
      }
    >
      <Problem error={emailAll.error} />
      <ul className="rows">
        {tenants.map((home) => (
          <Home key={home.leaseId} home={home} />
        ))}
      </ul>
    </Section>
  );
}

function Home({ home }: { home: ToWarn }) {
  const { leaseId, place, tenants, letter, toldAt } = home;
  const email = useAction(() => send(leaseId, 'send_message'));
  const text = useAction(() => send(leaseId, 'text_message'));
  const phones = tenants.flatMap(({ name, phone }) => (phone ? [{ name, phone }] : []));
  const noPhone = phones.length > 0 ? tenants.filter(({ phone }) => !phone).map(({ name }) => name) : [];
  return (
    <li className="freeze-home">
      <div className="grow">
        <Link to={`/leases/${leaseId}`} className="name">
          {listOf(tenants.map(({ name }) => name))}
        </Link>
        <span className="soft">{place}</span>
        {toldAt === null && noPhone.length > 0 && (
          <span className="soft">{tx`No phone number for ${listOf(noPhone)}`}</span>
        )}
        <details className="more">
          <summary>{t`What it says`}</summary>
          <p className="letter">{letter.body}</p>
        </details>
      </div>
      {toldAt === null ? (
        <div className="row-actions">
          {canEmail(home) && (
            <button
              type="button"
              className="button quiet"
              disabled={email.isBusy}
              onClick={() => email.run()}
            >
              {email.isBusy ? t`Sending…` : t`Email`}
            </button>
          )}
          <TextThem phones={phones} body={letter.body} isBusy={text.isBusy} onSent={() => void text.run()} />
          {!canEmail(home) && phones.length === 0 && (
            <Link to={`/leases/${leaseId}`}>{t`Add a phone or email`}</Link>
          )}
        </div>
      ) : (
        <span className="soft">{tx`Told ${dayName(dayOf(toldAt), localDate(new Date()))}`}</span>
      )}
      <Problem error={email.error ?? text.error} />
    </li>
  );
}
