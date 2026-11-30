import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { AgentStatus } from '../src/features/marketing/agentResearchClient';
import type { ResearchPreview } from '../src/features/marketing/researchClient';

const company = '/api/v1/marketing/companies';
const research = company + '/research-runs';
const agents = company + '/agent-research-runs';
const title = 'Synthetic dining campaign';
const password = process.env.AGENT_BROWSER_PASSWORD;
const evidenceDir = process.env.AGENT_BROWSER_EVIDENCE;
let diningRun: string;

test.describe.configure({ mode: 'serial' });
test.beforeEach(() => {
  test.skip(!password, 'Requires the isolated synthetic PR29A browser fixture.');
  test.setTimeout(65000);
});

async function signIn(page: Page, username: string) {
  await page.goto('/research');
  await page.getByLabel('Account name', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Campaign Advisor', exact: true })).toBeVisible();
}

async function screenshot(page: Page, file: string) {
  if (!evidenceDir) return;
  await mkdir(evidenceDir, { recursive: true });
  await page.screenshot({ path: join(evidenceDir, file + '.png'), fullPage: true, animations: 'disabled' });
}

async function preview(page: Page, product = title) {
  await page.getByLabel('Save research to').selectOption('standalone');
  await page.getByLabel('What are you trying to find?').fill('Find Cantonese YouTube reviews of affordable neighbourhood restaurants.');
  await page.getByLabel('Product or campaign').fill(product);
  await page.getByLabel('Target audience').fill('Hong Kong residents');
  await page.getByLabel('Budget cap (HKD)').fill('20000');
  await page.getByRole('combobox', { name: 'Primary channel', exact: true }).selectOption('youtube');
  await page.getByText('Research scope and alternatives', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Required deliverable', exact: true }).selectOption('dedicated_video');
  await page.getByRole('combobox', { name: 'Publication age', exact: true }).selectOption('maximum');
  await page.getByLabel('Maximum publication age (days)', { exact: true }).fill('90');
  await page.getByRole('combobox', { name: 'Content language', exact: true }).selectOption('yue');
  await page.getByLabel('Require evidence of this language').check();
  const response = page.waitForResponse((item) => new URL(item.url()).pathname === research + '/preview');
  await page.getByRole('button', { name: 'Preview research criteria', exact: true }).click();
  const result: ResearchPreview = await (await response).json();
  expect(result.execution.status, JSON.stringify(result.execution.issues)).toBe('ready');
  expect(result.effective_brief?.campaign).toMatchObject({ platform: 'youtube', deliverable: 'dedicated_video', language: 'yue', budget_minor: 2000000, market: 'HK' });
  expect(result.effective_brief?.max_evidence_age_days).toBe(90);
  await expect(page.getByRole('radio', { name: 'Standard research' })).toBeChecked();
}

async function start(page: Page, mode: 'agent' | 'legacy') {
  if (mode === 'agent') await page.getByRole('radio', { name: 'Local Agent Research' }).check();
  const route = mode === 'agent' ? agents : research;
  const result = page.waitForResponse((item) => item.request().method() === 'POST' && new URL(item.url()).pathname === route);
  await page.getByRole('button', { name: 'Confirm and start research', exact: true }).click();
  const response = await result;
  expect(response.status(), await response.text()).toBe(mode === 'agent' ? 202 : 200);
  const created = await response.json();
  await expect(page).toHaveURL(new RegExp(`research\\?${mode === 'agent' ? 'agent' : 'run'}=${created.id}`));
  return created.id as string;
}

async function receipt(page: Page, id: string): Promise<AgentStatus> {
  const response = await page.request.get(agents + '/' + id);
  expect(response.ok()).toBe(true);
  return response.json();
}

const accepted = (data: AgentStatus) => data.events.filter((event) => event.kind === 'action_accepted').map((event) => event.tool);

test('A and F — supports a funded dining recommendation, reopens, and remains usable on mobile', async ({ page }) => {
  await signIn(page, 'agent-dining');
  await preview(page);
  const id = await start(page, 'agent');
  diningRun = id;
  await expect(page.getByRole('heading', { name: 'Research progress' })).toBeVisible();
  await expect(page.getByText('Research complete', { exact: true }).first()).toBeVisible({ timeout: 40000 });
  await expect(page.getByRole('heading', { name: 'Creator comparison' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Campaign recommendation' })).toBeVisible();
  const run = await receipt(page, id);
  expect(accepted(run)).toEqual(['search_creators', 'inspect_creator', 'compare_creators', 'evaluate_campaign']);
  expect(run.result?.evidence.recommendation?.full.selected).toEqual(['a', 'b']);
  expect(run.result?.evidence.recommendation?.test.selected).toEqual(['b']);
  expect(run.result?.evidence.leads.map((lead) => lead.evidence.origin)).toEqual(['synthetic', 'synthetic']);
  const theme = page.getByRole('combobox', { name: 'Theme', exact: true });
  await theme.selectOption('light');
  await expect(page.locator('.business-research')).toHaveCSS('color-scheme', 'light');
  await expect(page.locator('.business-research')).toHaveCSS('background-color', 'rgb(243, 245, 249)');
  await screenshot(page, 'A-complete-desktop');
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  const candidates = page.getByRole('group', { name: 'Creators to compare' }).getByRole('checkbox');
  await candidates.nth(0).check();
  await candidates.nth(1).check();
  await page.getByRole('button', { name: 'Compare selected creators' }).click();
  await expect(page.getByText('Median views', { exact: false }).first()).toBeVisible();
  await screenshot(page, 'A-compare');
  await page.getByRole('button', { name: 'Evidence', exact: true }).click();
  const inspect = page.getByRole('button', { name: /^Inspect / }).first();
  await inspect.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Evidence inspector' })).toBeFocused();
  await expect(page.getByText('Verified account linkage', { exact: true })).toBeVisible();
  const inspector = page.getByRole('region', { name: 'Evidence inspector' });
  await expect(inspector.getByRole('heading', { name: 'Full budget' })).toBeVisible();
  await expect(inspector.getByRole('heading', { name: 'Test budget' })).toBeVisible();
  await expect(inspector.getByText('Decision evidence', { exact: true }).first()).toBeVisible();
  await expect(inspector.getByText(/Full budget · Quote used for allocation/)).toBeVisible();
  await expect(inspector.getByText(/Comparable measurement/).first()).toBeVisible();
  await screenshot(page, 'A-inspector');
  await page.keyboard.press('Escape');
  await expect(inspect).toBeFocused();
  await theme.selectOption('dark');
  await expect(page.locator('.business-research')).toHaveCSS('color-scheme', 'dark');
  await expect(page.locator('.business-research')).toHaveCSS('background-color', 'rgb(16, 21, 29)');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await screenshot(page, 'A-dark');
  await page.getByRole('button', { name: 'New research', exact: true }).click();
  await page.getByRole('button', { name: /Local Agent Research/ }).click();
  await expect(page).toHaveURL(new RegExp(id));
  await expect(page.getByRole('heading', { name: 'Campaign recommendation' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  const criteria = page.getByText('Confirmed brief', { exact: true });
  await criteria.focus();
  await expect(criteria).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(criteria.locator('..')).toHaveAttribute('open', '');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await screenshot(page, 'F-complete-mobile');
  await page.setViewportSize({ width: 1380, height: 900 });
  await screenshot(page, 'A-history');
  await page.getByRole('button', { name: 'Continue research', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Prepare a research continuation' })).toBeVisible();
  await screenshot(page, 'A-followup-preparation');
  await page.getByLabel('Budget cap (HKD)').fill('19000');
  await page.getByRole('button', { name: 'Preview research criteria', exact: true }).click();
  await expect(page.getByText('Campaign budget (minor units)', { exact: true })).toBeVisible();
  await screenshot(page, 'A-changed-criteria');
  const childResponse = page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/followups/start'));
  await page.getByRole('button', { name: 'Confirm and start research', exact: true }).click();
  const child = await childResponse;
  expect(child.status(), await child.text()).toBe(202);
  const childRun = await child.json();
  await expect(page.getByRole('button', { name: /Open parent research/ })).toBeVisible();
  await screenshot(page, 'A-parent-link');
  await page.getByRole('button', { name: /Open parent research/ }).click();
  await expect(page).toHaveURL(new RegExp(id));
  await expect(page.getByRole('button', { name: /Open continuation/ })).toBeVisible();

  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const childPath = '**/research-workspace/agent/' + childRun.id;
  await page.route(childPath, async route => {
    const response = await route.fetch();
    await held;
    await route.fulfill({ response }).catch(() => {});
  });
  await page.getByRole('button', { name: /Open continuation/ }).click();
  await expect(page.getByText('Checking current research access…', { exact: true })).toBeVisible();
  await page.getByRole('complementary', { name: 'Research history' })
    .getByRole('button', { name: new RegExp(id.slice(0, 8)) }).click();
  release();
  await expect(page).toHaveURL(new RegExp('agent=' + id));
  await expect(page.getByRole('button', { name: /Open continuation/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Open parent research/ })).toHaveCount(0);
  await page.unroute(childPath);

  let releaseCompany!: () => void;
  let heldResponse!: () => void;
  const companyHold = new Promise<void>(resolve => { releaseCompany = resolve; });
  const responseHeld = new Promise<void>(resolve => { heldResponse = resolve; });
  const oldCompanyPath = '**/research-workspace/agent/' + id;
  await page.route(oldCompanyPath, async route => {
    const response = await route.fetch();
    heldResponse();
    await companyHold;
    await route.fulfill({ response }).catch(() => {});
  }, { times: 1 });
  await page.getByRole('button', { name: 'Check current status' }).click();
  await responseHeld;
  const switchAccount = await page.request.post(company + '/session', {
    data: { username: 'agent-empty', password },
  });
  expect(switchAccount.ok()).toBeTruthy();
  await page.evaluate(() => {
    const channel = new BroadcastChannel('harbourline-signin');
    channel.postMessage('changed');
    channel.close();
  });
  await expect(page.getByText('This research is unavailable in your company workspace.')).toBeVisible();
  releaseCompany();
  await expect(page.getByRole('heading', { name: title, exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Campaign recommendation' })).toHaveCount(0);
});

test('B — shows useful leads when target-market evidence is missing', async ({ page }) => {
  await signIn(page, 'agent-missing');
  await preview(page, 'Synthetic audience gap campaign');
  const id = await start(page, 'agent');
  await expect(page.getByText('More evidence needed', { exact: true }).first()).toBeVisible({ timeout: 40000 });
  await expect(page.getByRole('heading', { name: 'Evidence gaps and next steps' })).toBeVisible();
  await expect(page.getByText('Request a current, independently reviewed target-market audience survey.').first()).toBeVisible();
  await expect(page.getByText('No supported paid allocation for this budget.')).toHaveCount(2);
  const result = await receipt(page, id);
  expect(accepted(result)).toEqual(['search_creators', 'inspect_creator', 'evaluate_campaign', 'search_creators']);
  expect(result.result?.evidence.leads).toHaveLength(2);
  await screenshot(page, 'B-incomplete-evidence');
});

test('C — stops after bounded expansion when the company catalog is empty', async ({ page }) => {
  await signIn(page, 'agent-empty');
  await preview(page, 'Synthetic empty catalog campaign');
  const id = await start(page, 'agent');
  await expect(page.getByText('More evidence needed', { exact: true }).first()).toBeVisible({ timeout: 40000 });
  await expect(page.getByRole('heading', { name: 'Local catalog coverage' })).toBeVisible();
  const result = await receipt(page, id);
  expect(accepted(result)).toEqual(['search_creators', 'search_creators', 'inspect_catalog_coverage']);
  expect(result.usage?.query_expansions).toBe(1);
  expect(result.result?.evidence.coverage?.profiles).toBe(0);
  expect(await (await page.request.get(research)).json()).toEqual([]);
  await screenshot(page, 'C-empty-catalog');
  await page.goto('/research?agent=' + diningRun);
  await expect(page.getByRole('alert').filter({ hasText: 'unavailable in your company workspace' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Campaign recommendation' })).toHaveCount(0);
});

test('D — cancels on mobile and reopens without a result', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'agent-cancel');
  await preview(page, 'Synthetic cancellation campaign');
  const id = await start(page, 'agent');
  await page.getByRole('button', { name: 'Cancel research', exact: true }).click();
  await expect(page.getByText('Research cancelled', { exact: true }).first()).toBeVisible();
  const cancelled = await receipt(page, id);
  await page.reload();
  await expect(page.getByText('Research cancelled', { exact: true }).first()).toBeVisible();
  const reopened = await receipt(page, id);
  expect(reopened.stop_reason).toBe('cancelled');
  expect(reopened.result).toBeNull();
  expect(reopened.usage?.accepted_results).toBe(cancelled.usage?.accepted_results);
  await screenshot(page, 'D-cancelled-mobile');
});

test('E — keeps Standard research and reopening on the legacy workflow', async ({ page }) => {
  await signIn(page, 'agent-empty');
  await preview(page, 'Synthetic legacy compatibility campaign');
  const id = await start(page, 'legacy');
  await expect.poll(async () => {
    const response = await page.request.get(research + '/' + id);
    return (await response.json()).state;
  }, { timeout: 40000 }).toBe('ready');
  await expect(page.getByRole('button', { name: /Standard Research/ })).toBeVisible();
  await page.getByRole('button', { name: 'New research', exact: true }).click();
  await page.getByRole('button', { name: /Standard Research/ }).click();
  await expect(page.getByRole('heading', { name: 'Synthetic legacy compatibility campaign', exact: true })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`run=${id}`));
  const legacy = await (await page.request.get(research + '/' + id)).json();
  expect(legacy.criteria_version).toBe('research-criteria-v1');
  await screenshot(page, 'E-legacy-reopened');
});
