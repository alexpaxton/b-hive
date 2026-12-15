import { expect, test, type Page } from '@playwright/test';
import { hiveConfig } from 'src/hive/config';
import { cellToPoint, fitLayout, STACK_CELL } from 'src/hive/grid';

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

/**
 * Drags a new sticky off the stack. It opens in edit mode, so a tap on the background
 * (20px from the left edge, outside the focused hex) ends the focus.
 */
async function addSticky(
  page: Page,
  stack: { x: number; y: number },
  to: { x: number; y: number },
) {
  const count = (await readStickies(page)).length;
  await drag(page, stack, to);
  await expect.poll(() => readStickies(page)).toHaveLength(count + 1);
  await expect(page.getByRole('textbox', { name: 'Sticky text' })).toBeFocused();
  await page.waitForTimeout(500);
  await page.mouse.click(20, stack.y);
  await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
  await page.waitForTimeout(800);
}

/** Opens the hive and gives the stack center in page px. */
async function openHive(page: Page) {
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
  return { x: box.x + center.x, y: box.y + center.y };
}

test('drag stickies off the stack, swap them and delete one', async ({ page }) => {
  const stack = await openHive(page);
  const up = { x: stack.x, y: stack.y - 100 };
  const down = { x: stack.x, y: stack.y + 100 };

  await addSticky(page, stack, up);
  await addSticky(page, stack, down);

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

test('tap a sticky to focus on it, tap the background or swipe up to end the focus', async ({
  page,
}) => {
  const stack = await openHive(page);
  const sticky = { x: stack.x, y: stack.y - 100 };
  await addSticky(page, stack, sticky);
  const before = await readStickies(page);
  const back = page.getByRole('button', { name: 'Back' });
  await expect(back).toBeVisible();

  // A tap focuses the sticky and does not move it. The back button goes away while in focus.
  await page.waitForTimeout(500);
  await page.mouse.click(sticky.x, sticky.y);
  await expect(back).toHaveCount(0);
  expect(await readStickies(page)).toEqual(before);

  // The focused hex is centered with 60px at each side, so a tap 20px from the left edge is background.
  await page.waitForTimeout(500);
  await page.mouse.click(20, stack.y);
  await expect(back).toBeVisible();

  // Swipe up ends the focus.
  await page.waitForTimeout(500);
  await page.mouse.click(sticky.x, sticky.y);
  await expect(back).toHaveCount(0);
  await page.waitForTimeout(500);
  await drag(page, { x: stack.x, y: stack.y + 100 }, { x: stack.x, y: stack.y - 50 });
  await expect(back).toBeVisible();
  expect(await readStickies(page)).toEqual(before);
});

test('the focused sticky has a text field that keeps the focus until the zoom out', async ({
  page,
}) => {
  const stack = await openHive(page);
  const sticky = { x: stack.x, y: stack.y - 100 };
  await addSticky(page, stack, sticky);
  const editor = page.getByRole('textbox', { name: 'Sticky text' });
  const box = await page.getByTestId('hive-canvas').boundingBox();
  if (!box) throw new Error('No canvas box');
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

  // A tap on a sticky opens view mode: the text is read-only. A tap on the text opens edit mode.
  await page.mouse.click(sticky.x, sticky.y);
  await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0);
  await expect(editor).not.toBeFocused();
  await expect(editor).not.toBeEditable();
  await editor.click();
  await expect(editor).toBeFocused();
  await expect(editor).toBeEditable();
  await page.keyboard.type('Buy milk');
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<string | undefined>((resolve) => {
            const open = indexedDB.open('b-hive');
            open.onsuccess = () => {
              const get = open.result.transaction('stickies').objectStore('stickies').getAll();
              get.onsuccess = () => {
                open.result.close();
                resolve((get.result as { text?: string }[])[0]?.text);
              };
            };
          }),
      ),
    )
    .toBe('Buy milk');

  // Inside the hex, below the text field: the focus and edit mode stay.
  await page.waitForTimeout(800);
  await page.mouse.click(center.x, center.y + 130);
  await expect(editor).toBeFocused();
  await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0);

  // The background: the focus ends and the text field loses focus.
  await page.mouse.click(box.x + 20, center.y);
  await expect(editor).not.toBeFocused();
  await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();

  // Focus again: view mode shows the saved text.
  await page.waitForTimeout(800);
  await page.mouse.click(sticky.x, sticky.y);
  await expect(editor).not.toBeFocused();
  await expect(editor).toHaveValue('Buy milk');
});

test('a touch tap on the text in view mode focuses the text field in the same tap', async ({
  page,
}) => {
  const stack = await openHive(page);
  const sticky = { x: stack.x, y: stack.y - 100 };
  await addSticky(page, stack, sticky);
  const editor = page.getByRole('textbox', { name: 'Sticky text' });
  await page.touchscreen.tap(sticky.x, sticky.y);
  await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0);
  await expect(editor).not.toBeFocused();
  await editor.tap();
  await expect(editor).toBeFocused();
  await expect(editor).toBeEditable();
});

test('a new sticky from the stack opens in edit mode and saves typed text', async ({ page }) => {
  const stack = await openHive(page);
  await drag(page, stack, { x: stack.x, y: stack.y - 100 });
  const editor = page.getByRole('textbox', { name: 'Sticky text' });
  await expect(editor).toBeFocused();
  await expect(editor).toBeEditable();
  await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0);
  await page.keyboard.type('New');
  await expect.poll(() => readStickies(page)).toHaveLength(1);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<string | undefined>((resolve) => {
            const open = indexedDB.open('b-hive');
            open.onsuccess = () => {
              const get = open.result.transaction('stickies').objectStore('stickies').getAll();
              get.onsuccess = () => {
                open.result.close();
                resolve((get.result as { text?: string }[])[0]?.text);
              };
            };
          }),
      ),
    )
    .toBe('New');
});

test('the text field holds at most 5 lines, wrapped lines included', async ({ page }) => {
  const stack = await openHive(page);
  const sticky = { x: stack.x, y: stack.y - 100 };
  await addSticky(page, stack, sticky);
  await page.mouse.click(sticky.x, sticky.y);
  const editor = page.getByRole('textbox', { name: 'Sticky text' });
  await editor.click();
  await expect(editor).toBeFocused();

  await page.keyboard.type('1\n2\n3\n4\n5\n6\n7');
  // The Enter keys that would make a 6th and 7th line are undone, so 6 and 7 go on line 5.
  await expect(editor).toHaveValue('1\n2\n3\n4\n567');

  // Long text wraps. It stops before a 6th line.
  await editor.fill('');
  await page.keyboard.type('word '.repeat(80));
  const value = await editor.inputValue();
  expect(value.length).toBeGreaterThan(20);
  expect(value.length).toBeLessThan(400);
});
