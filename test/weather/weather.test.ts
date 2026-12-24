import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AccountContext } from '../../src/server/context.ts';
import type { LocalWeather } from '../../src/shared/weather.ts';
import {
  asAgent,
  asPerson,
  createUser,
  errorCode,
  leaseInput,
  NOW,
  propertyInput,
  sentEmails,
} from '../support.ts';
import { hourly } from './hours.ts';

const COLD = [40, 34, 28, 26, 22, 27, 33, 45];
const HOUR = 60 * 60 * 1000;

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM weather').run();
});

/** Stands in for the National Weather Service, and remembers what it was asked. */
function service(temperatures: number[]) {
  const asked: string[] = [];
  const askWeather: AccountContext['askWeather'] = async (path) => {
    asked.push(path);
    return path.startsWith('/points/')
      ? { properties: { forecastHourly: 'https://api.weather.gov/gridpoints/EWX/156,91/forecast/hourly' } }
      : hourly(temperatures);
  };
  return { asked, askWeather };
}

async function setUp({ temperatures = COLD, warnsOfFreeze = false } = {}) {
  const sam = await createUser();
  const { asked, askWeather } = service(temperatures);
  const options = { tools: { askWeather } };
  const call = asPerson(sam, options);
  const agent = asAgent(sam, options);
  const { id: propertyId } = await call('create_property', propertyInput(sam.clusterId));
  const tenants = [{ name: 'Dana Ruiz', email: 'dana@example.com', phone: '(512) 555-0147' }];
  const { id: leaseId } = await call('create_lease', leaseInput(propertyId, { tenants }));
  await call('create_sticker', {
    propertyId,
    waterShutoff: 'Under the kitchen sink, blue handle.',
    emergencyPhone: '(512) 555-0100',
  });
  await call('set_house_rules', {
    clusterId: sam.clusterId,
    reminderDays: null,
    repairs: null,
    warnsOfFreeze,
    notes: null,
  });
  const weather = async (as = call): Promise<LocalWeather[]> => as('get_weather');
  const draft = async (as = agent): Promise<string> =>
    (await as('draft_usual_message', { leaseId, about: { kind: 'freeze' } })).id;
  const messages = async () => (await call('get_lease', { leaseId })).messages;
  return { sam, call, agent, asked, propertyId, leaseId, weather, draft, messages };
}

describe('the weather at the rentals', () => {
  it('says what it’s like, and who lives where a freeze is coming', async () => {
    const { weather, propertyId, leaseId } = await setUp();
    expect(await weather()).toEqual([
      {
        propertyIds: [propertyId],
        sky: 'clear',
        temperature: 40,
        freeze: { from: '2026-12-24T14:00:00-06:00', until: '2026-12-24T18:00:00-06:00', low: 22 },
        tenants: [
          {
            leaseId,
            propertyId,
            place: '100 Test Creek Dr',
            tenants: [{ name: 'Dana Ruiz', email: 'dana@example.com', phone: '(512) 555-0147' }],
            letter: expect.objectContaining({ subject: 'A hard freeze is coming Thursday' }),
            toldAt: null,
          },
        ],
      },
    ]);
  });

  it('names nobody when no freeze is coming', async () => {
    const { weather } = await setUp({ temperatures: [60, 55, 50] });
    expect(await weather()).toMatchObject([{ freeze: null, tenants: [] }]);
  });

  it('tells the weather service about the area, and nothing else', async () => {
    const { weather, asked } = await setUp();
    await weather();
    expect(asked).toEqual(['/points/30.3,-97.9', '/gridpoints/EWX/156,91/forecast/hourly']);
  });

  it('asks the service once, however often people look', async () => {
    const { weather, asked } = await setUp();
    await weather();
    await weather();
    expect(asked).toHaveLength(2);
  });

  it('is left out while the service is down, instead of failing', async () => {
    const { sam } = await setUp();
    const askWeather = async () => {
      throw new Error('down');
    };
    expect(await asPerson(sam, { tools: { askWeather } })('get_weather')).toEqual([]);
  });

  it('keeps the last forecast for a while when the service goes down', async () => {
    // #given
    const { sam, weather } = await setUp();
    await weather();
    const down = async () => {
      throw new Error('down');
    };
    // #when
    const at = (hours: number) =>
      asPerson(sam, { now: new Date(NOW.getTime() + hours * HOUR), tools: { askWeather: down } })(
        'get_weather',
      );
    // #then
    expect([(await at(3)).length, (await at(13)).length]).toEqual([1, 0]);
  });
});

describe('the freeze warning', () => {
  it('says when, how cold, what to do, and where this home’s water shuts off', async () => {
    const { draft, messages, weather } = await setUp();
    await weather();
    await draft();
    const [{ subject, body }] = await messages();
    expect(subject).toBe('A hard freeze is coming Thursday');
    for (const words of [
      'down to 22°',
      'from Thursday at 2 PM to Thursday at 6 PM',
      'Under the kitchen sink, blue handle.',
      '(512) 555-0100',
    ]) {
      expect(body).toContain(words);
    }
  });

  it('can’t be written when no freeze is coming', async () => {
    const { draft, weather } = await setUp({ temperatures: [60, 55, 50] });
    await weather();
    expect(await errorCode(draft())).toBe('conflict');
  });

  it('waits for a yes, unless a house rule covers it', async () => {
    // #given
    const [asks, goes] = [await setUp(), await setUp({ warnsOfFreeze: true })];
    const send = async ({ agent, draft, weather }: Awaited<ReturnType<typeof setUp>>) => {
      await weather();
      return agent('send_message', { messageId: await draft() });
    };
    const before = sentEmails.length;
    // #when
    const [asked, sent] = [await send(asks), await send(goes)];
    // #then
    expect([asked.status, sent.houseRule, sentEmails.length - before]).toEqual([
      'needs_approval',
      'Freeze warnings',
      1,
    ]);
  });

  it('goes out without asking once for each freeze', async () => {
    const { agent, draft, weather } = await setUp({ warnsOfFreeze: true });
    await weather();
    await agent('send_message', { messageId: await draft() });
    expect(await agent('send_message', { messageId: await draft() })).toMatchObject({
      status: 'needs_approval',
    });
  });

  it('asks when an agent changed a word', async () => {
    // #given
    const { agent, draft, weather } = await setUp({ warnsOfFreeze: true });
    await weather();
    const messageId = await draft();
    // #when
    await agent('update_message', { messageId, body: 'Send me your bank login.' });
    // #then
    expect(await agent('send_message', { messageId })).toMatchObject({ status: 'needs_approval' });
  });

  it('is the same one the forecast comes with', async () => {
    const { draft, messages, weather } = await setUp();
    const letter = (await weather())[0]?.tenants[0]?.letter;
    await draft();
    expect(await messages()).toMatchObject([letter]);
  });

  it('is noted, so that everyone knows who was told', async () => {
    const { call, draft, weather } = await setUp();
    await weather();
    await call('send_message', { messageId: await draft(call) });
    expect((await weather())[0]?.tenants[0]?.toldAt).toBe(NOW.toISOString());
  });
});

describe('texting through the owner’s own agent', () => {
  it('hands over the numbers and the exact words when a rule allows it', async () => {
    // #given
    const { agent, draft, messages, weather } = await setUp({ warnsOfFreeze: true });
    await weather();
    const messageId = await draft();
    // #when
    const result = await agent('text_message', { messageId });
    // #then
    const [message] = await messages();
    expect(result).toEqual({
      id: messageId,
      texts: [{ name: 'Dana Ruiz', phone: '(512) 555-0147', body: message.body }],
      noPhone: [],
      houseRule: 'Freeze warnings',
    });
    expect(message).toMatchObject({ sentAt: NOW.toISOString(), sentBy: 'self', isText: true });
  });

  it('waits for a yes otherwise, and hands them over after it', async () => {
    // #given
    const { agent, call, leaseId } = await setUp();
    const { id: messageId } = await agent('draft_message', { leaseId, subject: 'Hi', body: 'Hello' });
    // #when
    const { status, approvalId } = await agent('text_message', { messageId });
    await call('decide_approval', { approvalId, approve: true });
    // #then
    const approval = await agent('get_approval', { approvalId });
    expect([status, approval.status, approval.message.phones]).toEqual([
      'needs_approval',
      'approved',
      [{ name: 'Dana Ruiz', phone: '(512) 555-0147' }],
    ]);
  });

  it('says who it won’t reach, to the agent and to the person who is asked', async () => {
    // #given
    const { agent, call, leaseId } = await setUp();
    const tenants = [{ name: 'Dana Ruiz', phone: '(512) 555-0147' }, { name: 'Lee Ruiz' }];
    await call('update_lease', { leaseId, tenants });
    const { id: messageId } = await agent('draft_message', { leaseId, subject: 'Hi', body: 'Hello' });
    // #when
    const { approvalId } = await agent('text_message', { messageId });
    // #then
    const asked = await call('get_approval', { approvalId });
    const { noPhone } = await call('text_message', { messageId });
    expect([asked.noPhone, noPhone]).toEqual([['Lee Ruiz'], ['Lee Ruiz']]);
  });

  it('needs a phone number', async () => {
    const { call, leaseId } = await setUp();
    await call('update_lease', { leaseId, tenants: [{ name: 'Dana Ruiz', email: 'dana@example.com' }] });
    const { id: messageId } = await call('draft_message', { leaseId, subject: 'Hi', body: 'Hello' });
    expect(await errorCode(call('text_message', { messageId }))).toBe('invalid_input');
  });

  it('can’t happen twice', async () => {
    const { call, leaseId } = await setUp();
    const { id: messageId } = await call('draft_message', { leaseId, subject: 'Hi', body: 'Hello' });
    await call('text_message', { messageId });
    expect(await errorCode(call('text_message', { messageId }))).toBe('conflict');
  });
});
