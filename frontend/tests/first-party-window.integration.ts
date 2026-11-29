import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test.use({ trace: 'off' });

test('the operator preserves fractional source times and confirms the seven-day cutoff', async ({
  page,
}) => {
  test.setTimeout(90_000);
  test.skip(
    process.env.HARBOURLINE_RESEARCH_TEST_PILOT !== '1',
    'Requires an isolated company pilot.',
  );
  const token = process.env.MARKETING_OPERATOR_TOKEN;
  if (!token) throw Error('An isolated operator credential is required.');
  const base = '/api/v1/marketing';
  const creator = 'window-' + randomUUID().slice(0, 12);
  const password = randomUUID();
  const registered = await page.request.post(base + '/companies/registry', {
    headers: { Authorization: 'Bearer ' + token },
    data: { name: 'QA fractional window ' + creator, username: creator, password, claim_existing_pilot: true },
  });
  expect(registered.status()).toBe(201);
  const { id: company } = await registered.json();
  const assignment = await page.request.put(base + '/companies/registry/' + company + '/commercial-policy', {
    headers: { Authorization: 'Bearer ' + token },
    data: { expected: null, policy: 'commercial-v1' },
  });
  expect(assignment.status()).toBe(200);
  expect((await page.request.post(base + '/companies/session', { data: { username: creator, password } })).ok()).toBe(true);
  const intake = base + '/intelligence/operator/partner/receipts?company=' + company;
  const now = new Date();
  const day = (offset: number) =>
    new Date(now.getTime() + offset * 86400000).toISOString().slice(0, 10);
  const posted = day(-11) + 'T08:30:45.123456+08:00';
  const cutoff = day(-4) + 'T08:30:45.123456+08:00';
  const grant = {
    owner_ref: creator,
    authorization_ref: 'qa-window',
    attribution: 'Controlled QA source',
    expires_at: day(28) + 'T12:00:00Z',
    pilot_analytics: true,
    commercial_display: true,
    reviewed_purposes: {
      version: 'commercial-lexical-v1', company_id: company,
      lexical_index_and_retrieval: true, local_analytics: true, commercial_recommendation: true,
      customer_display: true, authenticated_mcp_disclosure: true, local_embeddings: false,
    },
  };
  const row = { creator_id: creator, evidence_ref: 'qa-source', observed_at: now.toISOString() };
  const response = await page.request.post(intake, {
    headers: { Authorization: 'Bearer ' + token },
    data: {
      grant: { ...grant, origin: 'creator_profile' },
      records: [
        {
          ...row,
          kind: 'profile',
          id: 'qa-profile',
          name: 'Controlled publication',
          accounts: [{ platform: 'instagram', account_id: creator, identity_review: 'verified-v1' }],
        },
      ],
    },
  });
  expect(response.ok()).toBe(true);
  await page.goto('/operations/intelligence-datasets');
  await page.getByLabel('Workstation operator credential', { exact: true }).fill(token);
  await page.getByRole('button', { name: 'Unlock Data Operations' }).click();
  await page.getByRole('button', { name: 'Load companies' }).click();
  await page.getByLabel('Dataset destination').selectOption(company);
  await page.getByText('Record creator-supplied evidence', { exact: true }).click();
  const form = page.locator('.first-party-entry form');
  await form.getByLabel('Evidence type').selectOption('content');
  await form.getByLabel('Creator reference').fill(creator);
  await form.getByLabel('Record identifier', { exact: true }).fill('qa-post');
  await form.getByLabel('Evidence reference').fill('qa-publication');
  await form.getByLabel('Observed or received at').fill(row.observed_at);
  await form.getByLabel('Platform account identifier').fill(creator);
  await form.getByLabel('Reviewed publication format').selectOption('short-video-v1');
  await form.getByLabel('Published at').fill(posted);
  await form.getByLabel('Permitted post text').fill('Controlled Hong Kong skincare and sunscreen short video review');
  await form.getByLabel('Content language').selectOption('yue');
  await form.getByLabel('Permission record identifier').fill('qa-content-grant');
  await form.getByLabel('Required attribution').fill(grant.attribution);
  await form.getByLabel('Permission expires').fill(grant.expires_at);
  await form.getByLabel('Company analysis is authorized.').check();
  await form.getByLabel('Display in this commercial workspace is authorized.').check();
  await form.getByLabel('Lexical indexing and retrieval are authorized.').check();
  await form.getByLabel('Commercial recommendation and allocation are authorized.').check();
  await form.getByLabel('Disclosure through authenticated company MCP clients is authorized.').check();
  const submit = form.getByRole('button', { name: 'Register reviewed evidence' });
  await submit.click();
  await expect(form.getByRole('status')).toContainText('Evidence registered');
  await form.getByLabel('Evidence type').selectOption('performance');
  await form.getByLabel('Record identifier', { exact: true }).fill('qa-short');
  await form.getByLabel('Evidence reference').fill('qa-short-source');
  await form.getByLabel('Permission record identifier').fill('qa-performance-grant');
  await form.getByLabel('Published content record identifier').fill('qa-post');
  await form.getByLabel('Platform account identifier').fill(creator);
  await form.getByLabel('Measurement window started').fill(posted);
  await form.getByLabel('Measurement scope').selectOption('paid');
  await form.getByLabel('Metric definition').selectOption('instagram-reel-views-v1');
  await form.getByLabel('The independent source verifies this scope, definition and window.').check();
  await form.getByRole('button', { name: 'Check linked content' }).click();
  await expect(form.getByRole('status')).toContainText(cutoff);
  await form.getByLabel('Views', { exact: true }).fill('9000');
  await form.getByLabel('Measurement window ended').fill(cutoff.replace('123456', '123455'));
  await submit.click();
  await expect(form.getByRole('status').filter({ hasText: 'Evidence registered' })).toContainText(
    'outside the seven-day comparison',
  );
  await form.getByLabel('Record identifier', { exact: true }).fill('qa-seven');
  await form.getByLabel('Measurement scope').selectOption('organic');
  await form.getByLabel('Evidence reference').fill('qa-seven-source');
  await form.getByLabel('Views', { exact: true }).fill('700');
  await form.getByLabel('Likes', { exact: true }).fill('21');
  await form.getByLabel('Comments', { exact: true }).fill('7');
  await form.getByRole('button', { name: 'Use confirmed seven-day cutoff' }).click();
  await expect(form.getByLabel('Measurement window ended')).toHaveValue(cutoff);
  await submit.click();
  await expect(form.getByRole('status').filter({ hasText: 'Evidence registered' })).toContainText(
    'matches the linked publication',
  );
  const result = await page.request.get(base + '/intelligence/partner/creators/' + creator);
  expect(result.ok()).toBe(true);
  const detail = await result.json();
  expect(detail.posts[0]).toMatchObject({
    content: { data: { published_at: posted } },
    performance: {
      data: { views: 700, window_end: cutoff },
      evidence: { reference: 'qa-seven-source' },
    },
    non_comparable: [{
      observation: {
        data: { views: 9000, window_end: cutoff.replace('123456', '123455'), measurement: { scope: 'paid' } },
        evidence: { reference: 'qa-short-source' },
      },
      reasons: ['measurement_scope_paid', 'measurement_window_end_mismatch'],
    }],
  });
  expect(detail.historical_by_platform.instagram.median_views).toMatchObject({
    value: '700',
    observations: 1,
  });
  expect(Number(detail.historical_by_platform.instagram.interaction_rate.value)).toBe(0.04);
  const campaign = {
    description: 'Skincare and sunscreen short video review', objective: 'awareness',
    platform: 'instagram', deliverable: 'short_video', market: 'HK', language: 'yue',
    require_language: true, currency: 'HKD', budget_minor: 3000000,
  };
  const report = await page.request.post(base + '/intelligence/partner/campaign-briefs', { data: campaign });
  expect(report.ok()).toBe(true);
  const evaluation = await report.json();
  expect(evaluation.plan.selected).toEqual([]);
  expect(evaluation.recommendations[0].limitations).toContain('observed_market_survey_required');
  await test.step('read current evidence at a 390 px mobile viewport', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/creators/company?platform=instagram&creator=' + creator);
    const profile = page.getByRole('region', { name: 'Creator profile' });
    await expect(profile.getByText('Comparable verified organic measurement')).toBeVisible();
    await expect(profile.getByText('Non-comparable measurement')).toBeVisible();
    await expect(profile.getByText('Paid traffic · Window end differs from the seven-day cutoff')).toBeVisible();
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/advisor');
  await page.getByLabel('Campaign name').fill('Controlled skincare decision');
  await page.getByLabel('Describe the campaign').fill('Skincare and sunscreen short video review');
  await page.getByLabel('Creator budget (HK$)').fill('30000');
  await page.getByLabel('Campaign platform').selectOption('instagram');
  await page.getByLabel('Campaign deliverable').selectOption('short_video');
  await page.getByLabel('Market', { exact: true }).fill('HK');
  await page.getByLabel('Campaign language').selectOption('yue');
  await page.getByRole('button', { name: 'Save brief', exact: true }).click();
  await page.getByRole('button', { name: 'Run Campaign Advisor' }).click();
  await expect(page.getByText('Research leads · 1')).toBeVisible();
  await expect(page.getByText('Observed market survey required · 1 creator')).toBeVisible();
  await page.getByRole('link', { name: 'Inspect plan' }).click();
  await expect(page.getByText('Observed market survey required · 1 creator')).toBeVisible();
  const run = await page.request.post(base + '/companies/research-runs', {
    data: {
      request_key: randomUUID(),
      brief: { campaign, product: 'Skincare and sunscreen', audience: 'Hong Kong viewers', max_evidence_age_days: 90 },
    },
  });
  expect(run.ok()).toBe(true);
  const { id } = await run.json();
  await page.goto('/research?run=' + id);
  const strategies = page.getByRole('button', { name: 'Compare strategies and evidence gaps' });
  await expect(strategies).toBeVisible({ timeout: 45_000 });
  await strategies.click();
  const lead = page.locator('details.rc-candidate').filter({ hasText: 'Controlled publication' });
  await expect(lead.getByText('Research lead', { exact: true })).toBeVisible();
  await lead.locator('summary').click();
  await expect(lead.getByText('Comparable verified organic measurement')).toBeVisible();
  await expect(lead.getByText('Non-comparable measurement')).toBeVisible();
});
