import { expect, test } from '@playwright/test';
import { createState } from '../src/core/game.js';
import { SAVE_KEY, decodeSave, encodeSave } from '../src/core/save.js';

test('WebKit portrait touch drives the drill, sells ore and restores progress', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(({ key, snapshot }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, snapshot);
  }, { key: SAVE_KEY, snapshot: encodeSave(createState(42)) });
  await page.goto('/');
  await page.locator('#start').tap();
  await expect(page.locator('#field')).toBeVisible();
  await expect(page.locator('#depth')).toHaveText('0 м');
  await expect.poll(() => page.locator('#mine').evaluate(canvas => canvas.getBoundingClientRect().width)).toBe(390);

  const down = page.locator('.drive-down');
  for (let row = 1; row <= 8; row += 1) {
    await down.tap();
    await expect(page.locator('#depth')).toHaveText(`${row * 4} м`);
  }
  await expect(page.locator('#cargo')).not.toHaveAttribute('aria-valuenow', '0');
  await page.locator('#scan').tap();
  await expect(page.locator('#scan')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#base').tap();
  await page.locator('[data-focus="auto-return"]').tap();
  await expect(page.locator('#depth')).toHaveText('0 м');
  await page.locator('#base').tap();
  await page.locator('[data-focus="sell"]').tap();
  await expect(page.getByRole('heading', { name: 'Рейс закрыт' })).toBeVisible();
  await page.getByRole('button', { name: 'Мастерская' }).tap();
  await page.locator('[data-focus="drill"]').tap();
  await expect(page.getByText('Бур · Ур. 2', { exact: true })).toBeVisible();

  const saved = decodeSave(await page.evaluate(key => localStorage.getItem(key), SAVE_KEY));
  expect(saved.upgrades.drill).toBe(2);
  await page.reload();
  await page.locator('#start').tap();
  await expect(page.locator('#depth')).toHaveText('0 м');
  await expect(page.locator('#credits')).toHaveText(new Intl.NumberFormat('ru').format(saved.credits));
  expect(errors).toEqual([]);
});
