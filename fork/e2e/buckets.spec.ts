import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';

const fixtures: Record<string, string> = {
  '/api/0/info': 'info.json',
  '/api/0/settings': 'settings.json',
  '/api/0/buckets': 'buckets.json',
  '/api/0/buckets/aw-watcher-window_fixture-host': 'bucket.json',
  '/api/0/buckets/aw-watcher-window_fixture-host/events': 'events.json',
  '/api/0/buckets/aw-watcher-window_fixture-host/events/count': 'count.json',
};

async function mockRecordedApi(page: Page) {
  const unexpected: string[] = [];
  await page.route('**/api/0/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/\/$/, '');
    const fixture = fixtures[path];
    if (route.request().method() !== 'GET' || !fixture) {
      unexpected.push(`${route.request().method()} ${path}`);
      await route.abort();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: readFileSync(join('fork/e2e/fixtures', fixture), 'utf8'),
    });
  });
  return unexpected;
}

test('inspect a recorded bucket', async ({ page }) => {
  const unexpected = await mockRecordedApi(page);
  await page.goto('/#/buckets');
  await expect(page.getByText('fixture-host', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: /aw-watcher-window_fixture-host/ }).click();
  await expect(page.getByText('currentwindow', { exact: true })).toBeVisible();
  await expect(page.getByText('aw-watcher-window', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/#\/buckets\/aw-watcher-window_fixture-host$/);
  await page.goBack();
  await expect(page).toHaveURL(/#\/buckets$/);
  await expect(page.getByText('fixture-host', { exact: true })).toBeVisible();
  expect(unexpected).toEqual([]);
});

test('switch settings panels and save the theme', async ({ page }) => {
  const unexpected = await mockRecordedApi(page);
  const settings: Record<string, unknown> = { locale: 'en', theme: 'light' };
  await page.route('**/api/0/settings**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/\/$/, '');
    const method = route.request().method();
    if (method === 'GET' && path === '/api/0/settings') {
      await route.fulfill({ json: settings });
    } else if (method === 'GET' && path === '/api/0/settings/aw-notify') {
      await route.fulfill({ json: null });
    } else if (method === 'POST' && path.startsWith('/api/0/settings/')) {
      settings[path.slice('/api/0/settings/'.length)] = route.request().postDataJSON();
      await route.fulfill({ json: null });
    } else {
      await route.fallback();
    }
  });

  await page.goto('/#/settings');
  await expect(page.getByRole('heading', { name: 'General', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Appearance', exact: true }).click();
  await expect(page).toHaveURL(/#\/settings\/appearance$/);
  await expect(page.getByRole('button', { name: 'Light', pressed: true })).toBeVisible();

  const dark = page.getByRole('button', { name: 'Dark', exact: true });
  await dark.click();
  await expect(dark).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => settings.theme).toBe('dark');
  await page.reload();
  await expect(dark).toHaveAttribute('aria-pressed', 'true');
  expect(unexpected).toEqual([]);
});
