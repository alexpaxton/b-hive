import { expect, test, type Page } from '@playwright/test';
import { hiveConfig } from '../src/hive/config';
import { cellToPoint, fitLayout, STACK_CELL } from '../src/hive/grid';

type Row = [id: number, q: number, r: number];

function readStickies(page: Page): Promise<Row[]> {
  return page.evaluate(
    () =>
      new Promise<Row[]>((resolve, reject) => {
        const open = indexedDB.open('b-hive');
        open.onerror = () => {
          reject(new Error('open failed'));
        };
        open.onsuccess = () => {
          const get = open.result.transaction('stickies').objectStore('stickies').getAll();
          get.onsuccess = () => {
            const rows = (get.result as { id: number; q: number; r: number }[]).map((s): Row => [
              s.id,
              s.q,
              s.r,
            ]);
            open.result.close();
            resolve(rows);
          };
        };
      }),
  );
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(from.x + ((to.x - from.x) * i) / 10, from.y + ((to.y - from.y) * i) / 10);
  }
  await page.mouse.up();
}

test('drag stickies off the stack, swap them and delete one', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Hive' }).click();
  const canvas = page.getByTestId('hive-canvas');
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('No canvas box');

  // Find the stack the same way the scene does. The test device has no safe area insets.
  // The default hex is 60px high, so rows are about 50px apart.
  const { hexSize, gap, edgeMargin } = hiveConfig.grid;
  const layout = fitLayout(
    {
      x: edgeMargin,
      y: edgeMargin,
      width: box.width - 2 * edgeMargin,
      height: box.height - 2 * edgeMargin,
    },
    hexSize,
    gap,
  );
  const center = cellToPoint(layout, STACK_CELL);
  const stack = { x: box.x + center.x, y: box.y + center.y };
  const up = { x: stack.x, y: stack.y - 100 };
  const down = { x: stack.x, y: stack.y + 100 };

  await drag(page, stack, up);
  await expect.poll(() => readStickies(page)).toHaveLength(1);
  await drag(page, stack, down);
  await expect.poll(() => readStickies(page)).toHaveLength(2);

  const [a, b] = await readStickies(page);
  if (!a || !b) throw new Error('Missing stickies');

  // Drag the upper sticky onto the lower one: they change places.
  await page.waitForTimeout(500);
  await drag(page, up, down);
  await expect
    .poll(async () => (await readStickies(page)).find((s) => s[0] === a[0]))
    .toEqual([a[0], b[1], b[2]]);

  // Drag a sticky back to the stack: it is deleted.
  await page.waitForTimeout(500);
  await drag(page, down, stack);
  await expect.poll(() => readStickies(page)).toHaveLength(1);
});

test('the back hex goes back to the list', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Hive' }).click();
  await expect(page.getByRole('heading', { name: 'Hive' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Items' })).toBeVisible();
});
