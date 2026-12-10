import { expect, test } from '@playwright/test';
import { createGame, createState, METERS_PER_TILE } from '../src/core/game.js';
import { BACKUP_KEY, SAVE_KEY, decodeSave, encodeSave } from '../src/core/save.js';
import { HEIGHT, HUB_X, ROCKS, WIDTH, tileAt } from '../src/core/world.js';

const screenshotDir = 'media/screenshots';

async function setSave(page, state = createState(42), settings = {}) {
  await page.addInitScript(({ key, snapshot, settings }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, snapshot);
    for (const [key, value] of Object.entries(settings)) {
      localStorage.setItem('nedra.setting.' + key, value);
    }
  }, { key: SAVE_KEY, snapshot: encodeSave(state), settings });
}

async function start(page) {
  await page.goto('/');
  await page.locator('#start').click();
  await expect(page.locator('#field')).toBeVisible();
  await expect.poll(() => page.locator('#mine').evaluate(canvas => canvas.width)).toBeGreaterThan(300);
}

function readDepth(page) {
  return page.locator('#depth').evaluate(node => Number.parseInt(node.textContent, 10));
}

function readCredits(page) {
  return page.locator('#credits').evaluate(node => Number(node.textContent.replace(/\s/g, '')));
}

async function readSave(page) {
  const raw = await page.evaluate(key => localStorage.getItem(key), SAVE_KEY);
  return decodeSave(raw);
}

async function descend(page, direction, meters) {
  await direction.down();
  try {
    await expect.poll(() => readDepth(page)).toBeGreaterThanOrEqual(meters);
  } finally {
    await direction.up();
  }
}

function keyboard(page, key) {
  return { down: () => page.keyboard.down(key), up: () => page.keyboard.up(key) };
}

async function touch(page, client, control) {
  const box = await page.locator(control).boundingBox();
  expect(box).toBeTruthy();
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  return {
    down: () => client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] }),
    up: () => client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
  };
}

function shot(page, name) {
  return page.screenshot({ path: `${screenshotDir}/${name}.png`, scale: 'css', animations: 'disabled' });
}

async function sellAndUpgrade(page) {
  await page.locator('#base').click();
  await page.locator('[data-focus="auto-return"]').click();
  await expect.poll(() => readDepth(page)).toBe(0);
  await expect(page.locator('#energy')).toHaveAttribute('aria-valuenow', '78');
  await page.locator('#base').click();
  const before = await readCredits(page);
  await page.locator('[data-focus="sell"]').click();
  await expect(page.getByRole('heading', { name: 'Рейс закрыт' })).toBeVisible();
  await expect.poll(() => readCredits(page)).toBeGreaterThan(before);
  await page.getByRole('button', { name: 'Мастерская' }).click();
  await page.locator('[data-focus="drill"]').click();
  await expect(page.getByText('Бур · Ур. 2', { exact: true })).toBeVisible();
  await expect(page.locator('#cargo')).toHaveAttribute('aria-valuenow', '0');
}

function deepWorld() {
  const game = createGame(createState(42));
  const state = game.state;
  const row = 143;
  function move(x, y) {
    const before = { x: state.x, y: state.y };
    game.tick(.001, { x, y });
    while (game.step) game.tick(.2);
    return before.x !== state.x || before.y !== state.y;
  }
  for (let trip = 0; trip < 60; trip++) {
    const ring = Math.floor(trip / 3) % 31 + 1;
    const x = trip % 3 === 0 ? HUB_X : Math.max(0, Math.min(WIDTH - 1, HUB_X + ring * (trip % 3 === 1 ? -1 : 1)));
    while (state.x !== x) {
      if (!move(Math.sign(x - state.x), 0)) throw new Error('Surface crossing blocked');
    }
    while (state.y < HEIGHT - 1 && game.cargoCount < game.stats.capacity) {
      const rock = ROCKS[tileAt(state, state.x, state.y + 1).rock];
      const safety = (state.y + 1) * game.energyCost(ROCKS.air) + 1;
      if (state.energy < game.energyCost(rock) + safety || !move(0, 1)) break;
      if (state.y === row && game.stats.energy >= 600 && game.stats.hull >= 150) return state;
    }
    while (state.y > 0) {
      if (!move(0, -1)) throw new Error('Return path blocked');
    }
    game.sell();
    for (const id of ['drill', 'battery', 'cargo', 'motor', 'scanner']) game.buy(id);
    game.drainEvents();
  }
  throw new Error('Screenshot route did not reach the Crystal Shield');
}

function watchErrors(page) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  return errors;
}

test('desktop expedition, pause, recovery and landscape gameplay captures', async ({ browser, page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = watchErrors(page);
  const requests = [];
  page.on('request', request => requests.push(new URL(request.url()).origin));
  await setSave(page, createState(42), { quality: 'high' });
  await start(page);
  await expect(page.locator('#region')).toHaveText('Предгорье');
  await shot(page, 'landscape-01-surface');
  await descend(page, keyboard(page, 'ArrowDown'), 32);
  await expect.poll(() => readDepth(page)).toBeGreaterThanOrEqual(32);
  await expect(page.locator('#cargo')).not.toHaveAttribute('aria-valuenow', '0');
  await page.keyboard.press('KeyC');
  await expect(page.locator('#scan')).toHaveAttribute('aria-pressed', 'true');
  await shot(page, 'landscape-02-survey');

  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Рейс на паузе' })).toBeVisible();
  const pausedDepth = await readDepth(page);
  await page.keyboard.down('ArrowDown');
  await page.waitForTimeout(475);
  await page.keyboard.up('ArrowDown');
  expect(await readDepth(page)).toBe(pausedDepth);
  await page.keyboard.press('Escape');

  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const hiddenDepth = await readDepth(page);
  await page.keyboard.down('ArrowDown');
  await page.waitForTimeout(400);
  await page.keyboard.up('ArrowDown');
  expect(await readDepth(page)).toBe(hiddenDepth);
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('#field')).toBeVisible();

  await sellAndUpgrade(page);
  await shot(page, 'landscape-03-workshop');
  const saved = await readSave(page);
  expect(saved.upgrades.drill).toBe(2);
  expect(saved.achievements.firstSale).toBe(true);
  expect(saved.sorties).toBe(1);
  await page.reload();
  await expect(page.locator('#start')).toHaveText('Продолжить экспедицию');
  await page.locator('#start').click();
  await expect.poll(() => readCredits(page)).toBe(saved.credits);
  await page.keyboard.press('KeyJ');
  await expect(page.getByRole('heading', { name: 'Коллекция минералов' })).toBeVisible();
  await expect(page.getByText('Медь', { exact: true })).toBeVisible();
  expect([...new Set(requests)]).toEqual(['http://127.0.0.1:4173']);
  expect(errors).toEqual([]);

  const deep = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'ru-RU' });
  try {
    const state = deepWorld();
    await setSave(deep, state, { quality: 'high' });
    await start(deep);
    expect(await readDepth(deep)).toBe(state.y * METERS_PER_TILE);
    await expect(deep.locator('#region')).toHaveText('Кристаллический щит');
    await shot(deep, 'landscape-04-crystal-shield');
  } finally { await deep.close(); }
});

test('mobile touch, short landscape, compact HUD and portrait gameplay captures', async ({ browser }) => {
  const mobile = await browser.newContext({
    locale: 'ru-RU', viewport: { width: 720, height: 1280 }, screen: { width: 720, height: 1280 },
    isMobile: true, hasTouch: true, deviceScaleFactor: 2,
  });
  const page = await mobile.newPage();
  const errors = watchErrors(page);
  try {
    await setSave(page, createState(42), { quality: 'high' });
    await start(page);
    const client = await mobile.newCDPSession(page);
    await shot(page, 'portrait-01-surface');
    await descend(page, await touch(page, client, '.drive-down'), 32);
    await page.locator('#scan').tap();
    await expect(page.locator('#scan')).toHaveAttribute('aria-pressed', 'true');
    await shot(page, 'portrait-02-survey');
    await sellAndUpgrade(page);
    await shot(page, 'portrait-03-workshop');

    await page.evaluate(({ key, snapshot }) => localStorage.setItem(key, snapshot), {
      key: SAVE_KEY, snapshot: encodeSave(deepWorld()),
    });
    await page.reload();
    await page.locator('#start').tap();
    await expect(page.locator('#region')).toHaveText('Кристаллический щит');
    await shot(page, 'portrait-04-crystal-shield');

    for (const [width, height] of [[320, 568], [390, 844], [844, 390], [768, 1024]]) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => page.locator('#mine').evaluate(canvas => canvas.getBoundingClientRect().width)).toBe(width);
      const layout = await page.evaluate(() => {
        const canvas = document.querySelector('#mine');
        const metrics = [...document.querySelectorAll('.telemetry-metric strong')].map(node => {
          const text = document.createRange();
          text.selectNodeContents(node);
          const { left, right } = text.getBoundingClientRect();
          return { left, right };
        });
        const drive = document.querySelector('#drive').getBoundingClientRect();
        const tools = document.querySelector('.field-tools').getBoundingClientRect();
        return {
          usablePixels: canvas.width * canvas.height,
          overlap: metrics.some((item, index) => index > 0 && metrics[index - 1].right > item.left + 1),
          toolsOverlap: drive.left < tools.right - 1,
          overflow: document.body.scrollWidth > innerWidth,
        };
      });
      expect(layout, `layout ${width}×${height}`).toMatchObject({ overlap: false, toolsOverlap: false, overflow: false });
      expect(layout.usablePixels).toBeLessThan(2_720_000);
    }
    await page.locator('#pause').tap();
    await page.locator('[data-focus="language"]').tap();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('heading', { name: 'Expedition paused' })).toBeVisible();
    await page.locator('#close').tap();
    await page.locator('#base').tap();
    await page.locator('[data-focus="rescue"]').tap();
    await page.locator('[data-focus="rescue-now"]').tap();
    await expect.poll(() => readDepth(page)).toBe(0);
    await expect(page.getByRole('heading', { name: 'Surface station' })).toBeVisible();
    expect((await readSave(page)).depthRecord).toBeGreaterThanOrEqual(480);
    expect(errors).toEqual([]);
  } finally { await mobile.close(); }
});

test('mouse input and a damaged primary save recover through the browser', async ({ page }) => {
  const errors = watchErrors(page);
  const backup = createState(42);
  backup.credits = 256;
  await page.addInitScript(({ key, backupKey, snapshot }) => {
    if (localStorage.getItem('test.nedra.corrupted')) return;
    localStorage.setItem('test.nedra.corrupted', 'initialized');
    localStorage.setItem(backupKey, snapshot);
    const damaged = JSON.parse(snapshot);
    damaged.version += 1;
    localStorage.setItem(key, JSON.stringify(damaged));
  }, { key: SAVE_KEY, backupKey: BACKUP_KEY, snapshot: encodeSave(backup) });
  await start(page);
  await expect(page.getByRole('status')).toContainText('восстановлен из резервного');
  expect(await readCredits(page)).toBe(256);
  const box = await page.locator('.drive-down').boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await descend(page, {
    down: () => page.mouse.down(), up: () => page.mouse.up(),
  }, 8);
  const depthBeforeSave = await readDepth(page);
  await expect.poll(async () => (await readSave(page))?.depthRecord).toBeGreaterThanOrEqual(depthBeforeSave);
  await page.reload();
  await page.locator('#start').click();
  expect(await readDepth(page)).toBeGreaterThanOrEqual(depthBeforeSave);
  expect(await readCredits(page)).toBe(256);
  expect(errors).toEqual([]);
});
