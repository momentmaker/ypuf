import { expect, test } from '@playwright/test';
import { addRental, localDay, newLandlord, op } from './people.ts';

test('rent is noted beside its door, and can be taken back', async ({ browser }) => {
  const page = await newLandlord(browser);
  await addRental(page, 'Nina Park');
  await page.goto('/rent');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/ isn’t in yet\.$/);

  await page.getByRole('button', { name: 'It’s paid: Nina Park' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Everybody has paid.');

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'It’s paid: Nina Park' })).toBeVisible();
});

test('a bill is paid with one tap, and can be taken back', async ({ browser }) => {
  const page = await newLandlord(browser);
  const { propertyId } = await addRental(page, 'Nina Park');
  await op(page, 'create_bill', {
    propertyId,
    title: 'Water',
    category: 'utilities',
    dueOn: localDay(3),
    amount: '62.50',
  });
  await page.goto('/bills');

  await page.getByRole('button', { name: 'It’s paid: Water' }).click();
  await expect(page.getByText('Water: paid today.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'It’s paid: Water' })).toBeHidden();

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'It’s paid: Water' })).toBeVisible();
});

test('a bill that somebody paid on another day still goes in the books that way', async ({ browser }) => {
  const page = await newLandlord(browser);
  const { propertyId } = await addRental(page, 'Nina Park');
  await op(page, 'create_bill', {
    propertyId,
    title: 'Water',
    category: 'utilities',
    dueOn: localDay(3),
    amount: '62.50',
  });
  await page.goto('/bills');

  await page.getByRole('button', { name: 'Edit Water' }).click();
  await page.getByRole('button', { name: 'Paid on another day, or another amount?' }).click();
  await page.getByLabel('Amount paid').fill('60');
  await page.getByRole('button', { name: 'Mark as paid' }).click();

  await expect(page.getByText('1 paid bill')).toBeVisible();
});

test('a repair leads from sending somebody to setting the day', async ({ browser }) => {
  const page = await newLandlord(browser);
  const { propertyId } = await addRental(page, 'Nina Park');
  await op(page, 'create_repair', { propertyId, title: 'Sink drips' });
  await page.goto('/repairs');
  await expect(page.getByRole('heading', { name: '1 thing to fix.' })).toBeVisible();

  await page.getByRole('link', { name: 'Send somebody' }).click();
  await page.getByLabel('Which day?').fill(localDay());
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Someone comes today')).toBeVisible();

  await page.goto('/repairs');
  await page.getByRole('link', { name: 'It’s done' }).click();
  await page.getByRole('button', { name: 'Mark as done' }).click();
  await expect(page.getByText(/^Fixed /)).toBeVisible();
  await expect(page.locator('.road-there.drove-off')).toBeAttached();
  await expect(page.getByRole('heading', { name: 'What it cost' })).toBeVisible();
});

test('the road ahead leads to whatever has a day, and back', async ({ browser }) => {
  const page = await newLandlord(browser);
  const { propertyId, street } = await addRental(page, 'Nina Park');
  const bill = { propertyId, title: 'Water', category: 'utilities', amount: '62.50' };
  await op(page, 'create_bill', { ...bill, dueOn: localDay(3) });
  await page.goto('/ahead');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Next: /);
  await expect(page.getByText(`$62.50, ${street}`)).toBeVisible();

  await page.getByRole('link', { name: 'Water' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Next: \$63 by /);
  await page.getByRole('link', { name: 'What’s ahead' }).click();
  await expect(page.getByRole('link', { name: 'Tax return' })).toBeVisible();
});

test('a month is a window in the tenant’s building, and says how its rent came in', async ({ browser }) => {
  const page = await newLandlord(browser);
  const { propertyId } = await addRental(page, 'Nina Park');
  const { clusters } = await op<{ clusters: [{ id: string }] }>(page, 'get_account');
  const about = { clusterId: clusters[0].id, propertyId, today: localDay() };
  const [{ id }] = await op<[{ id: string }]>(page, 'list_leases', about);
  await page.goto(`/leases/${id}`);
  const thisMonth = page.getByRole('button', { name: /: Not in yet$|: Late$/ }).first();
  await expect(thisMonth).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'It’s paid' }).click();
  await expect(page.getByText(/came in on/)).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/paid up/);

  await page.getByRole('button', { name: 'Payments' }).click();
  await expect(page.getByRole('cell', { name: 'Payment', exact: true })).toBeVisible();
});

test('each answer at tax time puts a paper in the box, and the last one closes it', async ({ browser }) => {
  const page = await newLandlord(browser);
  const { propertyId } = await addRental(page, 'Nina Park');
  const { clusters } = await op<{ clusters: [{ id: string }] }>(page, 'get_account');
  const year = Number(localDay().slice(0, 4)) - 1;
  await op(page, 'create_expense', {
    clusterId: clusters[0].id,
    propertyId,
    category: 'taxes',
    amount: '900.00',
    spentOn: `${year}-06-01`,
  });
  await page.goto(`/tax-time/${year}`);
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText(`3 questions before ${year} is ready.`);

  await page.getByRole('button', { name: 'Skip it for now' }).click();
  await expect(page.getByRole('heading', { name: /no insurance/ })).toBeVisible();
  await page.getByRole('button', { name: 'That’s right' }).click();
  await expect(heading).toHaveText(`2 questions before ${year} is ready.`);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(heading).toHaveText(`3 questions before ${year} is ready.`);

  // The one that was skipped comes last.
  for (const answer of ['That’s right', 'No driving', 'My tax preparer does that']) {
    await page.getByRole('button', { name: answer }).click();
    await expect(page.getByRole('button', { name: answer })).toBeHidden();
  }
  await expect(heading).toHaveText(`${year} is ready for your tax preparer.`);
  await expect(page.getByRole('link', { name: 'Get the tax pack' })).toBeVisible();
});

test('whoever keeps a repair as a repair has answered that question', async ({ browser }) => {
  const page = await newLandlord(browser);
  const { propertyId } = await addRental(page, 'Nina Park');
  const { clusters } = await op<{ clusters: [{ id: string }] }>(page, 'get_account');
  const year = Number(localDay().slice(0, 4)) - 1;
  await op(page, 'create_expense', {
    clusterId: clusters[0].id,
    propertyId,
    category: 'repairs',
    amount: '3000.00',
    spentOn: `${year}-06-01`,
    description: 'Replaced the water heater',
  });
  await page.goto(`/tax-time/${year}`);
  const question = page.getByRole('heading', { name: /repair or improvement\?$/ });
  while (!(await question.isVisible())) await page.getByRole('button', { name: 'Skip it for now' }).click();

  await page.getByRole('button', { name: 'Repair or improvement?' }).click();
  await page.getByRole('button', { name: 'Keep it as a repair' }).click();
  await expect(question).toBeHidden();
  await page.getByRole('button', { name: 'All questions' }).click();
  await expect(page.getByText('It’s fine there.')).toBeVisible();
});

test('the tax pack is there even when the questions don’t load', async ({ browser }) => {
  const landlord = await newLandlord(browser);
  await addRental(landlord, 'Nina Park');
  // With a service worker, requests can get past `route`.
  const context = await browser.newContext({
    storageState: await landlord.context().storageState(),
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  await page.route('**/api/op/check_tax_year', (route) => route.fulfill({ status: 500, json: {} }));
  await page.goto(`/tax-time/${Number(localDay().slice(0, 4)) - 1}`);
  await expect(page.getByRole('link', { name: 'Get the tax pack now' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('a charge from before the first rent can be marked as paid', async ({ browser }) => {
  const page = await newLandlord(browser);
  const nextMonth = localDay(32 - Number(localDay().slice(8)));
  const { leaseId } = await addRental(page, 'Nina Park', { countFrom: `${nextMonth.slice(0, 7)}-01` });
  await op(page, 'add_charge', { leaseId, kind: 'charge', on: localDay(), amount: '200.00', note: 'Window' });
  await page.goto(`/leases/${leaseId}`);
  await page.getByRole('button', { name: 'It’s paid' }).click();
  await expect(page.getByRole('button', { name: 'It’s paid' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
});

test('whoever paid since the last visit makes room for who still owes', async ({ browser }) => {
  const page = await newLandlord(browser);
  const { leaseId } = await addRental(page, 'Nina Park');
  await addRental(page, 'Omar Reyes');
  await page.goto('/rent');
  const names = page.getByRole('main').getByRole('link', { name: /Nina Park|Omar Reyes/ });
  await expect(names.first()).toHaveText('Nina Park');

  await names.first().click();
  await expect(page).toHaveURL(new RegExp(`/leases/${leaseId}`));
  await op(page, 'record_payment', { leaseId, paidOn: localDay(), amount: '3700.00' });
  await page.goBack();
  await expect(names.first()).toHaveText('Omar Reyes');
});

test('the pictures of the expenses lead to their rows in the table, and back', async ({ browser }) => {
  const page = await newLandlord(browser);
  const { propertyId } = await addRental(page, 'Nina Park');
  const { clusters } = await op<{ clusters: [{ id: string }] }>(page, 'get_account');
  const spend = (category: string, amount: string, vendor: string) =>
    op(page, 'create_expense', {
      clusterId: clusters[0].id,
      propertyId,
      spentOn: localDay(),
      amount,
      category,
      vendor,
    });
  await spend('insurance', '900.00', 'Pecan Mutual');
  await spend('repairs', '75.00', 'Ray Whitlock');
  await page.goto('/expenses');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^\$975 went out/);

  await page
    .getByRole('link', { name: /^Insurance/ })
    .first()
    .click();
  await expect(page.getByRole('table')).toContainText('Pecan Mutual');
  await expect(page.getByRole('table')).not.toContainText('Ray Whitlock');

  await page.getByRole('link', { name: 'Pictures' }).click();
  await expect(page.getByRole('heading', { name: 'Where it went' })).toBeVisible();

  await page.getByRole('link', { name: 'Table' }).click();
  await page.getByLabel('Year').selectOption('all');
  await expect(page.getByRole('table')).toBeVisible();
  await page.getByRole('link', { name: 'Pictures' }).click();
  await expect(page.getByRole('heading', { name: 'Where it went' })).toBeVisible();
});

test('who applied is never missing without a word', async ({ browser }) => {
  const landlord = await newLandlord(browser);
  const { propertyId } = await addRental(landlord, 'Nina Park');
  await op(landlord, 'create_listing', { propertyId, unitId: null });
  // With a service worker, requests can get past `route`.
  const context = await browser.newContext({
    storageState: await landlord.context().storageState(),
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  await page.route('**/api/op/list_applications', (route) => route.fulfill({ status: 500, json: {} }));

  await page.goto('/listings');

  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});
