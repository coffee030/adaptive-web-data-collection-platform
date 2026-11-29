import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

test.use({ trace: 'off', actionTimeout: 12_000, viewport: { width: 1440, height: 960 } });

test('synthetic company creator journey, guided intake and current-rights withdrawal', async ({ page }) => {
  test.setTimeout(120_000);
  const token = process.env.MARKETING_OPERATOR_TOKEN;
  const evidenceDir = process.env.PR28D_SCREENSHOTS;
  if (!token || !evidenceDir || process.env.HARBOURLINE_RESEARCH_TEST_PILOT !== '1') {
    throw new Error('Run only on the disposable PR28D pilot with a screenshot directory.');
  }
  const base = '/api/v1/marketing';
  const customer = base + '/intelligence/partner/creators';
  const datasets = base + '/intelligence/operator/partner/datasets/';
  const operator = { Authorization: 'Bearer ' + token };
  const credentials = { username: 'pr28d-reviewer', password: randomUUID() };
  const registration = await page.request.post(base + '/companies/registry', {
    headers: operator,
    data: { ...credentials, name: 'Synthetic PR28D review workspace', claim_existing_pilot: true },
  });
  expect(registration.status()).toBe(201);
  const { id: company } = await registration.json();
  expect((await page.request.put(base + '/companies/registry/' + company + '/commercial-policy', {
    headers: operator, data: { expected: null, policy: 'commercial-v1' },
  })).ok()).toBe(true);
  const now = Date.now();
  const instant = (days: number) => new Date(now + days * 86400000).toISOString();
  const names = {
    bowl: 'Synthetic · Neighbourhood Noodle Walks',
    cafe: 'Synthetic · Hong Kong Affordable Café and Neighbourhood Lunch Guide',
  };
  const observed = instant(-1), published = instant(-12), expiry = instant(30);
  const topic = 'affordable_neighbourhood_restaurant';
  const query = 'Affordable neighbourhood restaurant';
  for (const [id, name] of Object.entries(names)) {
    const common = { creator_id: id, observed_at: observed, evidence_ref: 'fixture-' + id };
    const source = (id: string, kind: string, extra: object) => ({ ...common, id, kind, ...extra });
    const linked = { platform: 'youtube', account_id: id + '-channel' };
    const deliveries: [string, ReturnType<typeof source>][] = [
      ['creator_profile', source(id + '-profile', 'profile', { name, accounts: [{ ...linked, handle: '@synthetic-' + id, identity_review: 'verified-v1', reviewed_at: observed }] })],
      ['creator_authored', source(id + '-post', 'content', { ...linked, published_at: published, text: query + ' dining review · 街坊粉麵', languages: ['yue'], reviewed_facts: [topic], format_review: 'standard-video-v1' })],
    ];
    if (id === 'bowl') deliveries.push(
      ['creator_first_party_performance', source(id + '-metrics', 'performance', { platform: 'youtube', post_id: id + '-post', window_end: instant(-5), views: 0, likes: 0, comments: 0, measurement: { account_id: linked.account_id, definition: 'youtube-video-views-v1', scope: 'organic', window_start: published, review: 'independent-v1' } })],
      ['creator_opt_in_survey', source(id + '-survey', 'audience', { platform: 'youtube', market: 'HK', share: '0.65', denominator: 48, period_start: instant(-40), period_end: instant(-14), data_status: 'observed' })],
      ['creator_quote', source(id + '-quote', 'quote', { platform: 'youtube', deliverable: 'dedicated_video', currency: 'HKD', amount_minor: 900000, quote_type: 'firm', valid_until: instant(7), terms: 'Synthetic dedicated video for workflow testing' })],
    );
    for (const [origin, record] of deliveries) {
      const response = await page.request.put(datasets + record.id + '?company=' + company, {
        headers: operator,
        data: {
          records: [record],
          grant: {
            origin, owner_ref: id, authorization_ref: 'fixture-permission', attribution: 'Synthetic PR28D test evidence',
            expires_at: expiry, pilot_analytics: true, commercial_display: true, company_plan_export: true,
            reviewed_purposes: { version: 'commercial-lexical-v1', company_id: company, lexical_index_and_retrieval: true, local_analytics: true, commercial_recommendation: true, customer_display: true, authenticated_mcp_disclosure: true, local_embeddings: false },
          },
        },
      });
      expect(response.ok(), record.id).toBe(true);
    }
  }
  const directory = '/creators/company';
  const profile = page.getByRole('region', { name: 'Creator profile' });
  await test.step('sign in, search and filter, read profile and restore keyboard focus', async () => {
    await page.goto(directory);
    await page.getByLabel('Account name').fill(credentials.username);
    await page.getByLabel('Password', { exact: true }).fill(credentials.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Creator Explorer' })).toBeVisible();
    await page.getByRole('textbox', { name: 'Creator name or content topic' }).fill(query);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByText('Filters and sort', { exact: true }).click();
    await page.getByRole('combobox', { name: 'Platform', exact: true }).selectOption('youtube');
    await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('yue');
    await page.getByLabel('Reviewed topic').selectOption(topic);
    await page.getByLabel('Publication recency').selectOption('90');
    await expect(page.getByRole('button', { name: names.bowl, exact: true })).toBeVisible();
    await expect(page.getByText(/Comparable verified organic performance/)).toBeVisible();
    await page.screenshot({animations: 'disabled', path: join(evidenceDir, '01-desktop-discovery.png')});
    await page.getByRole('button', { name: names.bowl, exact: true }).click();
    await expect(profile.getByText('Comparable verified organic measurement')).toBeVisible();
    await expect(profile.getByText('Observed views 0 · Likes 0 · Comments 0')).toBeVisible();
    await profile.getByText('Comparable verified organic measurement').scrollIntoViewIfNeeded();
    await page.screenshot({animations: 'disabled', path: join(evidenceDir, '02-desktop-profile.png')});
    await profile.getByRole('button', { name: 'Close profile' }).click();
    await expect(page.getByRole('button', { name: names.bowl, exact: true })).toBeFocused();
  });
  await test.step('compare shortlisted creators on one platform and proceed to Advisor', async () => {
    for (const name of Object.values(names)) await page.getByRole('button', { name: 'Shortlist ' + name, exact: true }).click();
    await page.getByRole('button', { name: 'Compare shortlist' }).click();
    const comparison = page.getByRole('dialog');
    await comparison.getByLabel('Comparison platform').selectOption('youtube');
    await expect(comparison.getByText('Comparable performance unavailable.')).toBeVisible();
    await expect(comparison.getByText(/48 opt-in respondents/)).toBeVisible();
    await expect(comparison.getByText(/HK\$9,000/)).toBeVisible();
    await page.screenshot({animations: 'disabled', path: join(evidenceDir, '03-desktop-comparison.png')});
    await comparison.getByRole('link', { name: 'Continue to Campaign Advisor' }).click();
    await expect(page).toHaveURL(/\/advisor$/);
    await expect(page.getByRole('heading', { name: 'Start a campaign' })).toBeVisible();
    await expect(page.getByRole('link', { name: '2 shortlisted creators' })).toBeVisible();
    await expect.poll(async () => {
      const response = await page.request.get(base + '/companies/campaigns');
      return (await response.json()).some((item: {draft: {shortlist: string[]}}) => item.draft.shortlist.join() === 'bowl,cafe');
    }).toBe(true);
  });
  await test.step('validate and submit a guided content record as operator', async () => {
    await page.goto('/operations/intelligence-datasets');
    await page.getByLabel('Workstation operator credential', { exact: true }).fill(token);
    await page.getByRole('button', { name: 'Unlock Data Operations' }).click();
    await page.getByRole('button', { name: 'Load companies' }).click();
    await page.getByLabel('Dataset destination').selectOption(company);
    await page.getByText('Record creator-supplied evidence', { exact: true }).click();
    await page.getByLabel('Find a registered creator').fill('cafe');
    await page.getByRole('button', { name: 'Find creators' }).click();
    await page.getByRole('combobox', { name: 'Registered creator', exact: true }).selectOption('cafe');
    await expect(page.getByText(/Selected creator.*Synthetic.*Guide/)).toBeVisible();
    const form = page.locator('.first-party-entry form');
    await form.getByLabel('Evidence type').selectOption('content');
    await form.getByRole('combobox', { name: 'Platform', exact: true }).selectOption('youtube');
    await form.getByLabel('Record identifier', { exact: true }).fill('cafe-followup');
    await form.getByLabel('Evidence reference', { exact: true }).fill('fixture-followup-proof');
    await form.getByLabel('Observed or received at').fill(observed);
    await form.getByLabel('Platform account identifier').fill('cafe-channel');
    await form.getByLabel('Published at').fill(instant(-7));
    await form.getByLabel('Permitted post text').fill('Synthetic follow-up affordable neighbourhood lunch review');
    await form.getByLabel('Content language').selectOption('yue');
    await form.getByLabel('Reviewed publication format').selectOption('standard-video-v1');
    await form.getByLabel('Permission record identifier').fill('fixture-followup-grant');
    await form.getByLabel('Required attribution').fill('Synthetic PR28D test evidence');
    await form.getByLabel('Permission expires').fill(expiry);
    for (const permission of ['analytics', 'display', 'lexical', 'recommendation', 'mcp']) await form.locator('input[name="' + permission + '"]').check();
    await form.getByRole('button', { name: 'Validate evidence' }).click();
    await expect(form.getByRole('status')).toContainText('Validation passed');
    expect((await (await page.request.get(customer + '/cafe')).json()).post_count).toBe(1);
    await form.getByRole('button', { name: 'Register reviewed evidence' }).click();
    await expect(form.getByRole('status')).toContainText('Evidence registered');
    await page.screenshot({animations: 'disabled', path: join(evidenceDir, '04-operator-intake-receipt.png')});
    await page.goto(directory + '?creator=cafe');
    await expect(profile.getByText('Synthetic follow-up affordable neighbourhood lunch review')).toBeVisible();
  });
  await test.step('inspect evidence gaps and use the profile and comparison at phone width', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(directory + '?platform=youtube&creator=cafe');
    await expect(profile.getByRole('heading', { name: names.cafe })).toBeVisible();
    await profile.getByRole('button', { name: 'Evidence and readiness' }).click();
    await expect(profile.getByText('A current firm quote is unavailable.')).toBeVisible();
    await expect(profile.getByText('Comparable historical performance is unavailable.')).toBeVisible();
    await expect(profile.getByRole('button', { name: 'Remove from shortlist' })).toBeVisible();
    await page.screenshot({animations: 'disabled', path: join(evidenceDir, '05-mobile-missing-evidence.png')});
    const request = await page.request.post(base + '/intelligence/partner/campaign-briefs', {data: {
      description: query, objective: 'awareness', budget_minor: 2000000, currency: 'HKD',
      platform: 'youtube', deliverable: 'dedicated_video', market: 'HK', language: 'yue', shortlist: ['cafe'],
    }});
    expect(request.ok()).toBe(true);
    expect((await request.json()).plan.selected).toEqual([]);
    await profile.getByRole('button', { name: 'Close profile' }).click();
    await page.getByRole('button', { name: 'Compare shortlist' }).click();
    const comparison = page.getByRole('dialog');
    await expect(comparison.getByText('Comparable performance unavailable.')).toBeVisible();
    const table = comparison.getByRole('region', { name: 'Creator comparison' });
    await expect(table).toBeVisible();
    expect(await table.evaluate(node => node.scrollWidth > node.clientWidth)).toBe(true);
    await table.focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => table.evaluate(node => node.scrollLeft)).toBeGreaterThan(0);
    await table.evaluate(node => { node.scrollLeft = 0; });
    await comparison.evaluate(node => { node.scrollTop = 0; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({animations: 'disabled', path: join(evidenceDir, '06-mobile-comparison.png')});
    await page.keyboard.press('Escape');
    await expect(comparison).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Compare shortlist' })).toBeFocused();
  });
  await test.step('withdraw through Operations and revisit the current shortlist', async () => {
    await page.setViewportSize({ width: 1440, height: 960 });
    const planInput = {
      description: query, objective: 'awareness', budget_minor: 2000000, currency: 'HKD',
      platform: 'youtube', deliverable: 'dedicated_video', market: 'HK', language: 'yue', shortlist: ['bowl'],
    };
    const plan = await page.request.post(base + '/intelligence/partner/campaign-briefs', { data: planInput });
    const result = await plan.json();
    expect(result.plan.selected).toEqual(['bowl']);
    const receipt = result.allocation_export_receipt;
    expect(receipt).toMatch(/^[0-9a-f]{64}$/);
    await page.goto('/operations/intelligence-datasets');
    const lock = page.getByRole('button', { name: 'Unlock Data Operations' });
    await expect(lock).toBeVisible();
    await page.getByLabel('Workstation operator credential', { exact: true }).fill(token);
    await lock.click();
    await page.getByRole('button', { name: 'Load companies' }).click();
    await page.getByLabel('Dataset destination').selectOption(company);
    await page.getByLabel('Dataset ID', {exact: true}).fill('bowl-profile');
    await page.getByRole('button', {name: 'Inspect dataset'}).click();
    await expect(page.getByRole('region', {name: 'Dataset status'})).toContainText('bowl-profile');
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', {name: 'Withdraw dataset'}).click();
    await expect(page.getByRole('region', {name: 'Dataset status'})).toContainText(/withdrawn/i);
    await page.goto(directory);
    await page.getByRole('button', { name: 'Compare shortlist' }).click();
    await expect(page.getByRole('dialog').getByText('1 selected creator is unavailable in this workspace.')).toBeVisible();
    await expect(page.getByRole('dialog')).not.toContainText(names.bowl);
    expect((await page.request.get(customer + '/bowl')).status()).toBe(404);
    await expect(page.getByText('Saving company campaign…')).toHaveCount(0);
    const campaign = (await (await page.request.get(base + '/companies/campaigns')).json())[0];
    const saved = await page.request.put(base + '/companies/campaigns/' + campaign.id, {data: {
      version: campaign.version, draft: { ...campaign.draft, evaluation: planInput },
    }});
    expect(saved.ok()).toBe(true);
    const { version } = await saved.json();
    const exportAttempt = await page.request.get(base + '/companies/campaigns/' + campaign.id + '/export?version=' + version + '&allocation=' + receipt);
    expect([403, 409]).toContain(exportAttempt.status());
    await page.screenshot({animations: 'disabled', path: join(evidenceDir, '07-desktop-withdrawn-shortlist.png')});
  });
});
