import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const companies = '/api/v1/marketing/companies';
const runs = companies + '/research-runs';

test('a company can resolve a conflict, run research and open its saved campaign directly', async ({ page, browser, baseURL }) => {
  const name = 'Controlled campaign ' + randomUUID().slice(0, 8);
  const username = 'review-' + randomUUID().slice(0, 8);
  const password = randomUUID();
  const registered = await page.request.post(companies + '/register', {
    data: { name, username, password },
  });
  expect(registered.status()).toBe(201);
  expect((await page.request.delete(companies + '/session')).status()).toBe(204);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/research');
  await page.getByLabel('Account name').fill(username);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Save research to').selectOption('new');
  await page.getByLabel('What are you trying to find?').fill('Find local café publications from the past 30 days.');
  await page.getByLabel('Product or campaign').fill(name);
  await page.getByLabel('Target audience').fill('Local weekday diners');
  await page.getByLabel('Budget cap (HKD)').fill('1200');
  await page.getByText('Research scope and alternatives', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Publication age', exact: true }).selectOption('maximum');
  await page.getByLabel('Maximum publication age (days)', { exact: true }).fill('90');
  await page.getByRole('button', { name: 'Preview research criteria', exact: true }).click();
  await page.getByLabel('Clarified maximum publication age (days)').fill('30');
  await page.getByRole('button', { name: 'Use maximum age and preview', exact: true }).click();
  const confirm = page.getByRole('button', { name: 'Confirm, create campaign and start research', exact: true });
  await expect(confirm).toBeEnabled();
  await page.screenshot({ path: test.info().outputPath('research-confirmation-mobile.png'), fullPage: true });
  const submission = page.waitForResponse(response => new URL(response.url()).pathname === runs &&
    response.request().method() === 'POST');
  await confirm.click();
  const submitted = await submission;
  expect(submitted.ok()).toBe(true);
  const { id, campaign_id: campaignId } = await submitted.json();
  expect(campaignId).toBeTruthy();
  await expect.poll(async () => (await (await page.request.get(runs + '/' + id)).json()).state,
    { timeout: 45_000 }).toBe('ready');
  const results = await page.request.get(runs + '/' + id + '/results');
  expect(results.ok()).toBe(true);
  const open = page.getByRole('link', { name: 'Open saved campaign' });
  await expect(open).toHaveAttribute('href', '/campaigns/' + campaignId);
  await expect(page.getByRole('button', { name: 'Adjust brief', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: test.info().outputPath('research-findings-desktop.png'), fullPage: true });
  await open.click();
  await expect(page.getByRole('link', { name: 'Research this campaign' })).toBeVisible();
  await expect(page).toHaveURL('/campaigns/' + campaignId);
  await page.goBack();
  await expect(open).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL('/campaigns/' + campaignId);

  const other = await browser.newContext({ baseURL });
  try {
    const separate = await other.request.post(companies + '/register', {
      data: { name: 'Separate ' + name, username: 'other-' + username, password: randomUUID() },
    });
    expect(separate.status()).toBe(201);
    expect((await other.request.get(companies + '/campaigns/' + campaignId)).status()).toBe(404);
    expect((await other.request.get(runs + '/' + id)).status()).toBe(404);
    expect((await other.request.get('/api/v1/sources')).status()).toBe(401);
    expect((await other.request.get('/api/v1/trends/wikimedia/provider')).status()).toBe(401);
  } finally {
    await other.close();
  }
});
