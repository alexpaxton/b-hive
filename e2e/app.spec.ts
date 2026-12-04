import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test('list screen shows items, New note and the drag card', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 1, name: 'Items' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Item 1', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Item 20', exact: true })).toBeAttached();
  expect(await page.getByRole('button', { name: /^Item \d+$/ }).count()).toBeGreaterThanOrEqual(20);
  await expect(page.getByRole('button', { name: 'New note' })).toBeVisible();
  // "Drag me" can come from aria-label or from visible text.
  await expect(
    page.getByLabel('Drag me', { exact: true }).or(page.getByText('Drag me', { exact: true })),
  ).toBeVisible();
});

test('open an item and go back', async ({ page }) => {
  await page.getByRole('button', { name: 'Item 3', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Item 3' })).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Items' })).toBeVisible();
});

test('save a note and keep it after reload', async ({ page }) => {
  const text = `Test note ${String(Date.now())}`;

  await page.getByRole('button', { name: 'New note' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'New note' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Note' }).fill(text);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(text)).toBeVisible();

  await page.reload();
  // The screen stack comes back from localStorage, the note from IndexedDB.
  await expect(page.getByRole('heading', { level: 1, name: 'New note' })).toBeVisible();
  await expect(page.getByText(text)).toBeVisible();
});

test('landscape shows the rotate message', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.getByText('Rotate your phone')).toBeVisible();
});

test('manifest has the install fields', async ({ request }) => {
  const response = await request.get('/b-hive/manifest.webmanifest');
  expect(response.ok()).toBe(true);
  const manifest = (await response.json()) as Record<string, unknown>;
  expect(manifest).toMatchObject({
    name: 'B-Hive',
    display: 'standalone',
    start_url: '/b-hive/',
  });
});
