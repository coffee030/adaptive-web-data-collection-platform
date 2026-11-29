import { expect, test } from '@playwright/test';

test('mobile Operations preserves the Trends and evidence navigation context', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/operations');
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  const operations = nav.getByRole('button', { name: 'Operations' });
  await operations.click();
  await nav.getByRole('link', { name: 'Worldwide trends' }).click();
  await expect(page.getByRole('heading', { name: 'Worldwide trends' })).toBeVisible();
  await expect(operations).toHaveAttribute('data-current', 'true');
  await expect(page.getByText('Awaiting approval', { exact: true })).toBeVisible();
  await page.getByText('Source access and timing', { exact: true }).click();
  await expect(page.getByRole('link', { name: /Wikimedia access policy/ })).toHaveAttribute('href', /^https:/);
  await page.getByRole('link', { name: 'Google Trending Now', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Market schedules' })).toBeVisible();
  await expect(page.getByText(/Source approval is required before scheduling checks/)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('trends-mobile.png'), fullPage: true });
  await page.goBack();
  await expect(page.getByRole('link', { name: 'Discover articles' })).toHaveAttribute('aria-current', 'page');
  await page.goForward();
  await expect(page.getByRole('heading', { name: 'Market schedules' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  const reply = await request.get('/api/v1/records?limit=1');
  expect(reply.ok()).toBe(true);
  const [record] = await reply.json();
  expect(record?.evidence_reference).toBeTruthy();
  await page.goto('/evidence/' + record.evidence_reference);
  await expect(page.getByRole('heading', { name: 'Evidence Metadata' })).toBeVisible();
  await expect(operations).toHaveAttribute('data-current', 'true');
  await operations.click();
  await expect(nav.getByRole('link', { name: 'Data Explorer' })).toHaveAttribute('aria-current', 'location');
  await page.keyboard.press('Escape');
  await expect(operations).toBeFocused();
});

test('an operator can pause, resume and confirm cancellation of a deferred fixture job', async ({ page, request }) => {
  const id = process.env.PR27_JOB_ID;
  expect(id).toBeTruthy();
  const endpoint = '/api/v1/collection-jobs/' + id;
  const completed = await (await request.get('/api/v1/records?limit=5')).json();
  expect(completed.length).toBeGreaterThan(0);
  await page.goto('/collection-jobs/' + id);
  await page.getByRole('button', { name: 'Pause job' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Pause confirmed.' })).toBeVisible();
  await page.getByRole('button', { name: 'Resume job' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Resume confirmed.' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel job' }).click();
  await expect(page.getByRole('button', { name: 'Keep job' })).toBeFocused();
  await page.getByRole('button', { name: 'Confirm cancellation' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Cancellation confirmed.' })).toBeVisible();
  expect((await (await request.get(endpoint)).json()).status).toBe('cancelled');
  const events = await (await request.get(endpoint + '/events')).json();
  expect(events.map((event: { kind: string }) => event.kind)).toEqual(expect.arrayContaining(['PAUSED', 'RESUMED', 'CANCELLED']));
  expect(await (await request.get('/api/v1/records?limit=5')).json()).toEqual(completed);
  await page.screenshot({ path: test.info().outputPath('job-cancelled.png'), fullPage: true });
});
