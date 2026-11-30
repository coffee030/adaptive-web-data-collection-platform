import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { AgentStatus } from '../src/features/marketing/agentResearchClient';

const base = '/api/v1/marketing';
const agents = base + '/companies/agent-research-runs';
const operator = process.env.PR29B_BROWSER_OPERATOR_TOKEN;
const password = process.env.AGENT_BROWSER_PASSWORD;
const evidenceDir = process.env.AGENT_BROWSER_EVIDENCE;

test.beforeEach(() => {
  test.skip(!password || !operator, 'Requires the isolated synthetic PR29B browser services.');
  test.setTimeout(90000);
});

async function screenshot(page: Page, name: string) {
  if (!evidenceDir) return;
  await mkdir(evidenceDir, { recursive: true });
  await page.screenshot({ path: join(evidenceDir, name + '.png'), fullPage: true, animations: 'disabled' });
}

async function prepare(page: Page, user: string, title: string, authorized = true) {
  await page.goto('/research');
  await page.getByLabel('Account name', { exact: true }).fill(user);
  await page.getByLabel('Password', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Campaign Advisor', exact: true })).toBeVisible();
  await page.getByLabel('Save research to').selectOption('standalone');
  await page.getByLabel('What are you trying to find?').fill('Find Cantonese YouTube reviews of affordable neighbourhood restaurants.');
  await page.getByLabel('Product or campaign').fill(title);
  await page.getByLabel('Target audience').fill('Hong Kong residents');
  await page.getByLabel('Budget cap (HKD)').fill('20000');
  await page.getByRole('combobox', { name: 'Primary channel', exact: true }).selectOption('youtube');
  await page.getByText('Research scope and alternatives', { exact: true }).click();
  await page.getByLabel('Discovery focus').fill('neighbourhood restaurants');
  await page.getByRole('combobox', { name: 'Required deliverable', exact: true }).selectOption('dedicated_video');
  await page.getByRole('combobox', { name: 'Publication age', exact: true }).selectOption('maximum');
  await page.getByLabel('Maximum publication age (days)', { exact: true }).fill('90');
  await page.getByRole('combobox', { name: 'Content language', exact: true }).selectOption('yue');
  await page.getByLabel('Require evidence of this language').check();
  await page.getByRole('button', { name: 'Preview research criteria', exact: true }).click();
  await page.getByRole('radio', { name: 'Hybrid Research', exact: true }).check();
  const confirmed = page.getByRole('button', { name: 'Confirm and start research', exact: true });
  await expect(confirmed).toBeDisabled();
  if (authorized) {
    await page.getByRole('radio', { name: /Authorize one collection from Synthetic dining publisher/ }).check();
  } else {
    await expect(page.getByText(/no matching approved capability/)).toBeVisible();
    await page.getByRole('radio', { name: 'Continue with existing evidence only' }).check();
  }
  await expect(confirmed).toBeEnabled();
}

async function start(page: Page) {
  const started = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === agents);
  await page.getByRole('button', { name: 'Confirm and start research', exact: true }).click();
  const response = await started;
  expect(response.status(), await response.text()).toBe(202);
  const run: AgentStatus = await response.json();
  expect(run.mode).toBe('hybrid');
  return run.id;
}

async function status(page: Page, id: string): Promise<AgentStatus> {
  const response = await page.request.get(agents + '/' + id);
  expect(response.ok()).toBe(true);
  return response.json();
}

test('A — approved Hybrid Research completes from the local catalog without a job', async ({ page }) => {
  await prepare(page, 'agent-dining', 'Synthetic complete hybrid campaign');
  const id = await start(page);
  await expect(page.getByText('Research complete', { exact: true }).first()).toBeVisible({ timeout: 40000 });
  const result = await status(page, id);
  expect(result.acquisition).toBeNull();
  expect(result.usage?.external_requests).toBe(0);
  expect(result.result?.evidence.recommendation?.full.selected.length).toBeGreaterThan(0);
  await screenshot(page, 'A-hybrid-local');
});

test('B C F G — verifies a real linked collection, research receipt, mobile reopen and withdrawal', async ({ page }) => {
  const title = 'Synthetic dining acquisition campaign';
  await prepare(page, 'hybrid-browse', title);
  await screenshot(page, 'B-authorization');
  const id = await start(page);
  await page.getByRole('button', { name: 'Activity', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Linked acquisition' })).toBeVisible({ timeout: 40000 });
  await screenshot(page, 'B-live-acquisition-progress');
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Research evidence from collection' })).toBeVisible({ timeout: 40000 });
  await expect(page.getByText('More evidence needed', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/Obtain verified account linkage/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Campaign recommendation' })).toHaveCount(0);
  await screenshot(page, 'B-C-published');
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await expect(page.getByText('Track B stayed unchanged.', { exact: false })).toBeVisible();
  await screenshot(page, 'C-impact');
  await page.getByRole('button', { name: 'Evidence', exact: true }).click();
  await page.getByRole('button', { name: /^Inspect / }).first().click();
  await expect(page.getByText('Unverified account linkage', { exact: true })).toBeVisible();
  await screenshot(page, 'C-evidence-inspector');
  const result = await status(page, id);
  expect(result.acquisition?.requests).toBe(4);
  expect(result.publication?.records[0]?.synthetic).toBe(true);
  expect(result.events.map(event => event.kind)).toEqual(expect.arrayContaining([
    'acquisition_authorized', 'collection_queued', 'collection_running', 'publication_pending', 'revision_transition', 'replanned',
  ]));
  await page.getByRole('button', { name: 'New research', exact: true }).click();
  await page.getByRole('button', { name: /Hybrid Research/ }).click();
  await expect(page).toHaveURL(new RegExp(id));
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('heading', { name: 'Research evidence from collection' })).toBeVisible();
  await page.getByRole('button', { name: 'Activity', exact: true }).click();
  const receipt = page.getByText('Publication receipt and collection details', { exact: true });
  await receipt.focus();
  await expect(receipt).toBeFocused();
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await screenshot(page, 'G-reopened-mobile');

  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await expect(page.getByText('Track B stayed unchanged.', { exact: false })).toBeVisible();
  const scopeRoute = base + '/operator/agent-acquisition/capabilities';
  const headers = { Authorization: 'Bearer ' + operator };
  const response = await page.request.get(scopeRoute + '?company_id=hybrid-browse', { headers });
  expect(response.ok()).toBe(true);
  const reviewed = (await response.json())[0];
  expect((await page.request.post(scopeRoute + '/' + reviewed.id + '/revoke', { headers })).ok()).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('alert').filter({ hasText: /original authority or catalog evidence changed/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Research evidence from collection' })).toHaveCount(0);
  await expect(page.getByText('Track B stayed unchanged.', { exact: false })).toHaveCount(0);
  await screenshot(page, 'F-current-rights');
});

test('D — reports missing approved scope without an HTTP request', async ({ page }) => {
  await prepare(page, 'hybrid-blocked', 'Synthetic blocked campaign', false);
  const id = await start(page);
  await expect(page.getByText(/Select a matching reviewed capability/)).toBeVisible({ timeout: 40000 });
  const result = await status(page, id);
  expect(result.acquisition).toBeNull();
  expect(result.usage?.external_requests).toBe(0);
  await screenshot(page, 'D-blocked');
});

test('E — cancels an owned linked job and reopens the receipt', async ({ page }) => {
  const title = 'Synthetic cancellation campaign';
  await prepare(page, 'hybrid-cancel', title);
  const id = await start(page);
  await page.getByRole('button', { name: 'Activity', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Linked acquisition' })).toBeVisible({ timeout: 40000 });
  await page.getByRole('button', { name: 'Cancel research' }).click();
  await expect(page.getByText('Research cancelled', { exact: true }).first()).toBeVisible();
  const result = await status(page, id);
  expect(result.publication).toBeNull();
  expect(result.acquisition?.job_state).toBe('cancelled');
  await page.getByRole('button', { name: 'New research', exact: true }).click();
  await page.getByRole('button', { name: /Hybrid Research/ }).click();
  await expect(page).toHaveURL(new RegExp(id));
  await expect(page.getByText('Research cancelled', { exact: true }).first()).toBeVisible();
  await screenshot(page, 'E-cancelled');
});

test('clears an open Inspector and comparison after real catalog withdrawal and discards a signed-out read', async ({ page }) => {
  const title = 'Synthetic rights and measurement campaign';
  await prepare(page, 'agent-rights', title, false);
  await page.getByRole('radio', { name: 'Local Agent Research', exact: true }).check();
  const started = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === agents);
  await page.getByRole('button', { name: 'Confirm and start research', exact: true }).click();
  const submitted = await started;
  expect(submitted.ok(), await submitted.text()).toBeTruthy();
  const id = (await submitted.json()).id;
  await expect(page.getByText('More evidence needed', { exact: true }).first()).toBeVisible({ timeout: 40000 });

  const inspect = async (target: Page) => {
    await target.getByRole('button', { name: 'Evidence', exact: true }).click();
    await target.getByRole('button', { name: 'Inspect Fixture rights-zero', exact: true }).click();
    await expect(target.getByRole('region', { name: 'Evidence inspector' }).getByText(/0 views/).first()).toBeVisible();
  };
  await inspect(page);
  const comparison = await page.context().newPage();
  await comparison.goto('/research?agent=' + id + '&mode=agent');
  await comparison.getByRole('button', { name: 'Compare', exact: true }).click();
  const candidates = comparison.getByRole('group', { name: 'Creators to compare' });
  await candidates.getByRole('checkbox', { name: 'Fixture rights-zero' }).check();
  await candidates.getByRole('checkbox', { name: 'Fixture rights-missing' }).check();
  await comparison.getByRole('button', { name: 'Compare selected creators' }).click();
  await expect(comparison.getByText("Measurement unavailable", { exact: true }).first()).toBeVisible();
  await screenshot(comparison, 'H-zero-and-missing-comparison');

  const operatorDataset = base + '/intelligence/operator/partner/datasets/rights-zero-quote';
  const headers = { Authorization: 'Bearer ' + operator };
  const query = { company: 'agent-rights' };
  const existing = await page.request.get(operatorDataset, { headers, params: query });
  expect(existing.ok()).toBeTruthy();
  const withdrawn = await page.request.delete(operatorDataset, {
    headers, params: { ...query, expected_imported_at: (await existing.json()).imported_at },
  });
  expect(withdrawn.status(), await withdrawn.text()).toBe(204);
  for (const target of [page, comparison]) {
    await target.bringToFront();
    await target.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(target.getByRole('alert').filter({ hasText: /Current rights restrict/ })).toBeVisible();
    await expect(target.getByRole('heading', { name: title, exact: true })).toHaveCount(0);
    await expect(target.getByRole('region', { name: 'Evidence inspector' })).toHaveCount(0);
    await expect(target.getByText('Fixture rights-zero', { exact: true })).toHaveCount(0);
  }
  await screenshot(page, 'H-restricted-inspector');
  await comparison.close();

  let release!: () => void;
  let received!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  const captured = new Promise<void>(resolve => { received = resolve; });
  await page.route('**/research-workspace/agent/' + id, async route => {
    const response = await route.fetch();
    received();
    await hold;
    await route.fulfill({ response }).catch(() => {});
  }, { times: 1 });
  await page.getByRole('button', { name: 'Check current status' }).click();
  await captured;
  expect((await page.request.delete(base + '/companies/session')).status()).toBe(204);
  await page.evaluate(() => window.dispatchEvent(new Event('company-session')));
  await expect(page.getByText('Your session ended.', { exact: false })).toBeVisible();
  release();
  await expect(page.getByRole('heading', { name: 'Campaign Advisor', exact: true })).toHaveCount(0);
});
