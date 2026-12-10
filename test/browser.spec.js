import { expect, test } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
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
  return page.locator('#depth').evaluate(node => Number(node.textContent.replace(/\D/g, '')));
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

const joystickDirections = {
  center: [0, 0],
  up: [0, -1],
  right: [1, 0],
  down: [0, 1],
  left: [-1, 0],
};

async function joystickPoint(page, direction, fraction = .35) {
  const box = await page.locator('#drive').boundingBox();
  expect(box).toBeTruthy();
  const [x, y] = joystickDirections[direction];
  return { x: box.x + box.width * (.5 + x * fraction), y: box.y + box.height * (.5 + y * fraction) };
}

function touchJoystick(page, client, direction = 'down') {
  async function send(type, where, fraction) {
    const point = await joystickPoint(page, where, fraction);
    await client.send('Input.dispatchTouchEvent', { type, touchPoints: [{ ...point, id: 1 }] });
  }
  return {
    down: (where = direction) => send('touchStart', where),
    move: (where, fraction) => send('touchMove', where, fraction),
    up: () => client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
    cancel: () => client.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }),
  };
}

async function tapJoystick(page, direction) {
  const { x, y } = await joystickPoint(page, direction);
  await page.touchscreen.tap(x, y);
}

async function joystickOffset(page) {
  return page.locator('#joystick-knob').evaluate(knob => {
    const puck = knob.getBoundingClientRect();
    const base = document.querySelector('#drive').getBoundingClientRect();
    return {
      x: puck.x + puck.width / 2 - base.x - base.width / 2,
      y: puck.y + puck.height / 2 - base.y - base.height / 2,
    };
  });
}

function shot(page, name, scale = 'css') {
  return page.screenshot({ path: `${screenshotDir}/${name}.png`, scale, animations: 'disabled' });
}

async function sellAndUpgrade(page) {
  await expect(page.locator('#base-label')).toHaveText('Подъём');
  await page.locator('#base').click();
  await page.locator('[data-focus="auto-return"]').click();
  await expect.poll(() => readDepth(page)).toBe(0);
  await expect(page.locator('#energy')).toHaveAttribute('aria-valuenow', '78');
  await expect(page.locator('#base-label')).toHaveText('Сдать груз');
  await page.locator('#base').click();
  const before = await readCredits(page);
  await page.locator('[data-focus="sell"]').click();
  await expect(page.getByRole('heading', { name: 'Рейс закрыт' })).toBeVisible();
  await expect.poll(() => readCredits(page)).toBeGreaterThan(before);
  await expect(page.locator('#base-label')).toHaveText('Мастерская');
  await page.getByRole('dialog').getByRole('button', { name: 'Мастерская' }).click();
  const drill = page.locator('[data-focus="drill"]');
  await expect(drill).toHaveText('Улучшить · 105');
  await drill.click();
  await expect(page.getByText('Бур · Ур. 2/20', { exact: true })).toBeVisible();
  await expect(page.locator('#cargo')).toHaveAttribute('aria-valuenow', '0');
}

function driveTile(game, x, y) {
  const before = { x: game.state.x, y: game.state.y };
  game.tick(.001, { x, y });
  while (game.step) game.tick(.2);
  return before.x !== game.state.x || before.y !== game.state.y;
}

function replayWorld(reached) {
  const game = createGame(createState(42));
  const state = game.state;
  for (let trip = 0; trip < 60; trip++) {
    const ring = Math.floor(trip / 3) % 31 + 1;
    const x = trip % 3 === 0 ? HUB_X : Math.max(0, Math.min(WIDTH - 1, HUB_X + ring * (trip % 3 === 1 ? -1 : 1)));
    while (state.x !== x) {
      if (!driveTile(game, Math.sign(x - state.x), 0)) throw new Error('Surface crossing blocked');
    }
    while (state.y < HEIGHT - 1 && game.cargoCount < game.stats.capacity) {
      const rock = ROCKS[tileAt(state, state.x, state.y + 1).rock];
      const safety = (state.y + 1) * game.energyCost(ROCKS.air) + 1;
      if (state.energy < game.energyCost(rock) + safety || !driveTile(game, 0, 1)) break;
      if (reached(game)) return state;
    }
    while (state.y > 0) {
      if (!driveTile(game, 0, -1)) throw new Error('Return path blocked');
    }
    game.sell();
    for (const id of ['drill', 'battery', 'cargo', 'motor', 'scanner']) game.buy(id);
    game.drainEvents();
  }
  throw new Error('Replay did not reach the requested geology');
}

function deepWorld() {
  return replayWorld(game => game.state.y === 143 && game.stats.energy >= 600 && game.stats.hull >= 150);
}

function benitoiteWorld() {
  return replayWorld(game => {
    const { state } = game;
    if (state.y < 181 || state.y >= 218 || state.hull <= 12) return false;
    const next = tileAt(state, state.x, state.y + 1);
    return next.ore === 'benitoite' && game.cargoCount + next.richness <= game.stats.capacity;
  });
}

function caveWorld() {
  const game = createGame(deepWorld());
  const { state } = game;
  const natural = createState(state.seed);
  for (let step = 0; step < 4; step++) {
    if (!driveTile(game, 0, -1)) throw new Error('Cave approach blocked');
  }
  if (tileAt(natural, state.x, state.y).rock !== 'air') throw new Error('Cave entrance was not generated');
  for (let step = 0; step < 4; step++) {
    if (tileAt(natural, state.x - 1, state.y).rock !== 'air' || !driveTile(game, -1, 0)) {
      throw new Error('Natural cavern passage blocked');
    }
  }
  return state;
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
  await expect(page.locator('#base-label')).toHaveText('Мастерская');
  await expect(page.locator('#brief-title')).toContainText(/мед/i);
  await expect(page.locator('#brief-detail')).toContainText(/↓|вниз/i);
  await shot(page, 'landscape-01-surface');
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => readDepth(page)).toBe(4);
  await page.keyboard.press('KeyC');
  await expect(page.locator('#scan-legend')).toHaveText('Медь ↓ · 4 м отсюда');
  await page.keyboard.press('KeyC');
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
  await page.locator('#close').click();
  await descend(page, keyboard(page, 'ArrowDown'), 80);
  await expect(page.locator('#region')).toHaveText('Гранитный пояс');
  await shot(page, 'landscape-03-granite-belt');
  await page.keyboard.press('Escape');
  const saved = await readSave(page);
  expect(saved.upgrades.drill).toBe(2);
  expect(saved.achievements.firstSale).toBe(true);
  expect(saved.sorties).toBe(1);
  expect(saved.y * METERS_PER_TILE).toBeGreaterThanOrEqual(80);
  await page.reload();
  await expect(page.locator('#start')).toHaveText('Продолжить экспедицию');
  await page.locator('#start').click();
  await expect.poll(() => readCredits(page)).toBe(saved.credits);
  expect(await readDepth(page)).toBe(saved.y * METERS_PER_TILE);
  await page.keyboard.press('KeyJ');
  await expect(page.getByRole('heading', { name: 'Коллекция минералов' })).toBeVisible();
  await expect(page.getByText('Медь', { exact: true })).toBeVisible();
  expect([...new Set(requests)]).toEqual(['http://127.0.0.1:4173']);
  expect(errors).toEqual([]);

  const deep = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'ru-RU' });
  try {
    const state = caveWorld();
    await setSave(deep, state, { quality: 'high' });
    await start(deep);
    expect(await readDepth(deep)).toBe(state.y * METERS_PER_TILE);
    await expect(deep.locator('#region')).toHaveText('Кристаллический щит');
    await deep.keyboard.press('ArrowLeft');
    await expect.poll(async () => (await readSave(deep))?.x).toBe(state.x - 1);
    expect((await readSave(deep)).hull).toBe(state.hull);
    await shot(deep, 'landscape-04-crystal-shield');
  } finally { await deep.close(); }
});

test('mobile touch, short landscape, compact HUD and portrait gameplay captures', async ({ browser }) => {
  const mobile = await browser.newContext({
    locale: 'ru-RU', viewport: { width: 360, height: 640 }, screen: { width: 360, height: 640 },
    isMobile: true, hasTouch: true, deviceScaleFactor: 2,
  });
  const page = await mobile.newPage();
  const errors = watchErrors(page);
  try {
    await setSave(page, createState(42), { quality: 'high' });
    await start(page);
    const client = await mobile.newCDPSession(page);
    await expect(page.locator('#brief-detail')).toContainText(/джойстик.*(?:вниз|↓)/i);
    await shot(page, 'portrait-01-surface', 'device');
    await descend(page, touchJoystick(page, client), 36);
    await page.locator('#scan').tap();
    await expect(page.locator('#scan')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#brief-title')).toHaveText('Пора на поверхность');
    await expect(page.locator('#brief-detail')).toBeVisible();
    await expect(page.locator('#brief-scan')).toBeHidden();
    await shot(page, 'portrait-02-survey', 'device');
    await sellAndUpgrade(page);
    await page.locator('#close').tap();
    await descend(page, touchJoystick(page, client), 80);
    await expect(page.locator('#region')).toHaveText('Гранитный пояс');
    await shot(page, 'portrait-03-granite-belt', 'device');

    const cave = caveWorld();
    await page.evaluate(({ key, snapshot }) => localStorage.setItem(key, snapshot), {
      key: SAVE_KEY, snapshot: encodeSave(cave),
    });
    await page.reload();
    await page.locator('#start').tap();
    await expect(page.locator('#region')).toHaveText('Кристаллический щит');
    await tapJoystick(page, 'left');
    await expect.poll(async () => (await readSave(page))?.x).toBe(cave.x - 1);
    expect((await readSave(page)).hull).toBe(cave.hull);
    await shot(page, 'portrait-04-crystal-shield', 'device');

    for (const [width, height] of [[320, 568], [360, 640], [390, 844], [844, 390], [768, 1024]]) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => page.locator('#mine').evaluate(canvas => canvas.getBoundingClientRect().width)).toBe(width);
      const layout = await page.evaluate(() => {
        const canvas = document.querySelector('#mine');
        const metrics = [...document.querySelectorAll('.telemetry-metric strong')]
          .filter(node => node.getClientRects().length)
          .map(node => {
            const text = document.createRange();
            text.selectNodeContents(node);
            const { left, right } = text.getBoundingClientRect();
            return { left, right };
          });
        const drive = document.querySelector('#drive').getBoundingClientRect();
        const tools = document.querySelector('.field-tools').getBoundingClientRect();
        const horizontalOverlap = Math.min(drive.right, tools.right) - Math.max(drive.left, tools.left);
        const verticalOverlap = Math.min(drive.bottom, tools.bottom) - Math.max(drive.top, tools.top);
        return {
          usablePixels: canvas.width * canvas.height,
          overlap: metrics.some((item, index) => index > 0 && metrics[index - 1].right > item.left + 1),
          toolsOverlap: horizontalOverlap > 1 && verticalOverlap > 1,
          dockClipped: [drive, tools].some(rect => rect.left < -1 || rect.top < -1 ||
            rect.right > innerWidth + 1 || rect.bottom > innerHeight + 1),
          driveWidth: drive.width,
          driveHeight: drive.height,
          smallestTool: Math.min(...[...document.querySelectorAll('.field-tools button')].map(button => {
            const rect = button.getBoundingClientRect();
            return Math.min(rect.width, rect.height);
          })),
          overflow: document.body.scrollWidth > innerWidth,
        };
      });
      expect(layout, `layout ${width}×${height}`).toMatchObject({ overlap: false, toolsOverlap: false, dockClipped: false, overflow: false });
      expect(layout.driveWidth).toBeGreaterThanOrEqual(99);
      expect(Math.abs(layout.driveWidth - layout.driveHeight)).toBeLessThan(2);
      expect(layout.smallestTool).toBeGreaterThanOrEqual(43.5);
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

test('joystick drag, dead zone, cancellation and mirrored touch controls', async ({ browser }) => {
  const context = await browser.newContext({
    locale: 'ru-RU', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
  });
  const page = await context.newPage();
  const errors = watchErrors(page);
  const drive = page.locator('#drive');
  const active = /.*/;
  const cardinal = /^(up|down|left|right)$/;
  try {
    await setSave(page);
    await start(page);
    await expect(drive).toHaveAttribute('aria-describedby', 'drive-hint');
    const joystick = touchJoystick(page, await context.newCDPSession(page));
    const original = await drive.boundingBox();
    expect(original.x).toBeGreaterThan(195);

    await joystick.down('center');
    await expect(drive).toHaveAttribute('data-active', active);
    await expect(drive).not.toHaveAttribute('data-direction', cardinal);
    await page.waitForTimeout(475);
    expect(await readDepth(page)).toBe(0);

    await joystick.move('down');
    await expect(drive).toHaveAttribute('data-direction', 'down');
    await expect.poll(async () => (await joystickOffset(page)).y).toBeGreaterThan(5);
    await expect.poll(() => readDepth(page)).toBeGreaterThanOrEqual(12);

    await joystick.move('center');
    await expect(drive).not.toHaveAttribute('data-direction', cardinal);
    await expect.poll(async () => Math.abs((await joystickOffset(page)).y)).toBeLessThan(2);
    await page.waitForTimeout(525);
    const neutralDepth = await readDepth(page);
    await page.waitForTimeout(500);
    expect(await readDepth(page)).toBe(neutralDepth);

    // The finger crosses the center and leaves the pad while the pointer remains captured.
    await joystick.move('up', .72);
    await expect(drive).toHaveAttribute('data-direction', 'up');
    await expect.poll(() => readDepth(page)).toBeLessThan(neutralDepth);
    await joystick.up();
    await expect(drive).not.toHaveAttribute('data-active', active);
    await expect(drive).not.toHaveAttribute('data-direction', cardinal);
    await expect.poll(async () => Math.abs((await joystickOffset(page)).y)).toBeLessThan(2);

    await joystick.down('down');
    await expect(drive).toHaveAttribute('data-direction', 'down');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: 'Рейс на паузе' })).toBeVisible();
    await expect(drive).not.toHaveAttribute('data-active', active);
    await joystick.up();
    await page.keyboard.press('Escape');
    await expect(page.locator('#dialog-backdrop')).toBeHidden();

    await joystick.down('down');
    await expect(drive).toHaveAttribute('data-direction', 'down');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await expect(drive).not.toHaveAttribute('data-active', active);
    await joystick.move('left');
    await expect(drive).not.toHaveAttribute('data-direction', cardinal);
    await joystick.up();

    await joystick.down('center');
    await expect(drive).toHaveAttribute('data-active', active);
    await joystick.cancel();
    await expect(drive).not.toHaveAttribute('data-active', active);

    await joystick.down('down');
    await expect(drive).toHaveAttribute('data-direction', 'down');
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(drive).not.toHaveAttribute('data-active', active);
    await expect(drive).not.toHaveAttribute('data-direction', cardinal);
    await joystick.up();
    await page.setViewportSize({ width: 390, height: 844 });

    await page.locator('#pause').tap();
    await expect(page.getByText('Расположение управления')).toBeVisible();
    await page.locator('[data-focus="hand"]').tap();
    await expect(page.locator('#field')).toHaveAttribute('data-hand', 'left');
    await page.locator('#close').tap();
    const mirrored = await drive.boundingBox();
    const tools = await page.locator('.field-tools').boundingBox();
    expect(mirrored.x + mirrored.width).toBeLessThan(195);
    expect(tools.x).toBeGreaterThanOrEqual(mirrored.x + mirrored.width - 1);
    await page.reload();
    await page.locator('#start').tap();
    await expect(page.locator('#field')).toHaveAttribute('data-hand', 'left');
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

test('workshop previews a locked rank and the expanded geology yields real benitoite', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = watchErrors(page);
  const early = createGame(createState(42));
  for (let step = 0; step < 8; step++) expect(driveTile(early, 0, 1)).toBe(true);
  for (let step = 0; step < 8; step++) expect(driveTile(early, 0, -1)).toBe(true);
  expect(early.sell()).toBeGreaterThan(0);
  expect(early.buy('drill')).toBe(true);
  expect(early.buy('drill')).toBe(true);
  await setSave(page, early.state, { quality: 'high' });
  await start(page);
  await expect(page.locator('#brief-detail')).toHaveText('Бур берёт гранит. Продолжайте спуск.');
  await page.locator('#base').click();
  const purchase = page.locator('[data-focus="drill"]');
  const row = purchase.locator('..');
  await expect(row).toContainText('Бур · Ур. 3/20');
  await expect(row).toContainText('Новая порода · Базальт');
  await expect(row).toContainText('Откроется при глубине 48 м');
  await expect(purchase).toBeDisabled();
  await page.screenshot({ path: testInfo.outputPath('workshop-rank-preview.png') });

  const geology = benitoiteWorld();
  const previous = geology.discovered.benitoite ?? 0;
  await page.evaluate(({ key, snapshot }) => localStorage.setItem(key, snapshot), {
    key: SAVE_KEY, snapshot: encodeSave(geology),
  });
  await page.reload();
  await page.locator('#start').click();
  await expect(page.locator('#region')).toHaveText('Гнейсовый пояс');
  expect(await readDepth(page)).toBe(geology.y * METERS_PER_TILE);
  await page.keyboard.press('KeyC');
  await expect(page.locator('#scan')).toHaveAttribute('aria-pressed', 'true');
  await shot(page, 'landscape-05-gneiss-benitoite-vein');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#notice')).toContainText(/Бенитоит ×\d/);
  await expect.poll(() => readDepth(page)).toBe((geology.y + 1) * METERS_PER_TILE);
  await page.locator('#log').click();
  await expect(page.getByRole('dialog').getByText('Бенитоит', { exact: true })).toBeVisible();
  expect((await readSave(page)).discovered.benitoite).toBeGreaterThan(previous);
  expect(errors).toEqual([]);
});

test('workshop guarantees recovery when the starter strata have been exhausted', async ({ page }) => {
  const errors = watchErrors(page);
  const state = createState(1);
  state.depthRecord = 17 * METERS_PER_TILE;
  state.credits = 52;
  for (let index = WIDTH; index < WIDTH * 18; index++) state.removed[index] = true;
  await setSave(page, state);
  await start(page);
  await page.locator('#base').click();
  await expect(page.getByText('Бур · Ур. 1/20', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Принять помощь', exact: true }).click();
  await expect(page.getByText('Бур · Ур. 2/20', { exact: true })).toBeVisible();
  const saved = await readSave(page);
  expect(saved.credits).toBe(0);
  expect(saved.upgrades.drill).toBe(2);
  expect(errors).toEqual([]);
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
  const point = await joystickPoint(page, 'down');
  await page.mouse.move(point.x, point.y);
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

test('reward settlement, pause and Web Audio in the isolated SDK contract fixture', async ({ page }) => {
  const errors = watchErrors(page);
  await setSave(page);
  await page.addInitScript(() => {
    const audio = AudioContext.prototype;
    for (const method of ['resume', 'suspend']) {
      const original = audio[method];
      audio[method] = async function (...args) {
        await original.apply(this, args);
        window.nedraTestAudioState = this.state;
      };
    }
  });
  await page.route('**/platform.json', route => route.fulfill({
    json: { platform: 'gamepush', projectId: '42', publicToken: 'test-fixture', testMode: true },
  }));
  await page.route('https://gamepush.com/sdk/game-score.js?**', route => {
    const callback = new URL(route.request().url()).searchParams.get('callback');
    return route.fulfill({
      contentType: 'application/javascript',
      body: `
        const adEvents = new Map();
        window[${JSON.stringify(callback)}]({
          language: 'ru', isDev: true, isPaused: false,
          player: { ready: Promise.resolve() }, on() {},
          gameStart() {}, gameplayStart() {}, gameplayStop() {},
          ads: {
            isAdblockEnabled: false, isRewardedAvailable: true, isFullscreenAvailable: false,
            on(name, listener) { adEvents.set(name, listener); },
            showRewardedVideo() {
              return new Promise(resolve => {
                adEvents.get('rewarded:start')();
                window.nedraSettleTestAd = value => {
                  adEvents.get('rewarded:close')();
                  resolve(value);
                };
              });
            }
          }
        });
      `,
    });
  });

  await start(page);
  await descend(page, keyboard(page, 'ArrowDown'), 16);
  await page.locator('#base').click();
  const offer = page.locator('[data-focus="reward-supplies"]');
  await expect(offer).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.nedraTestAudioState)).toBe('running');
  const before = Number(await page.locator('#cargo').getAttribute('aria-valuenow'));
  const depth = await readDepth(page);

  await offer.click();
  await expect(page.getByText('Показ рекламы', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.nedraTestAudioState)).toBe('suspended');
  expect(await readDepth(page)).toBe(depth);
  expect(Number(await page.locator('#cargo').getAttribute('aria-valuenow'))).toBe(before);
  await page.evaluate(() => window.nedraSettleTestAd(false));
  await expect(offer).toBeEnabled();
  expect(Number(await page.locator('#cargo').getAttribute('aria-valuenow'))).toBe(before);
  await expect.poll(() => page.evaluate(() => window.nedraTestAudioState)).toBe('running');

  await offer.click();
  await expect(page.getByText('Показ рекламы', { exact: true })).toBeVisible();
  await page.evaluate(() => window.nedraSettleTestAd(true));
  await expect(page.locator('#cargo')).toHaveAttribute('aria-valuenow', String(before + 2));
  await expect(offer).toBeHidden();
  expect((await readSave(page)).supplyUsed).toBe(true);
  expect(errors).toEqual([]);
});

test('Chromium render cadence and heap diagnostics during an expedition', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors = watchErrors(page);
  await setSave(page, createState(42), { quality: 'high' });
  await start(page);
  const cdp = await page.context().newCDPSession(page);
  const heapBefore = await cdp.send('Runtime.getHeapUsage');

  await page.keyboard.down('ArrowDown');
  let samples;
  try {
    samples = await page.evaluate(() => new Promise(resolve => {
      const deltas = [];
      const end = performance.now() + 3000;
      let previous;
      function record(now) {
        if (previous !== undefined) deltas.push(now - previous);
        previous = now;
        if (now < end) requestAnimationFrame(record);
        else resolve(deltas);
      }
      requestAnimationFrame(record);
    }));
  } finally { await page.keyboard.up('ArrowDown'); }

  const heapAfter = await cdp.send('Runtime.getHeapUsage');
  const depth = await readDepth(page);
  const canvasPixels = await page.locator('#mine').evaluate(canvas => canvas.width * canvas.height);
  expect(depth).toBeGreaterThanOrEqual(24);
  expect(samples.length).toBeGreaterThan(20);
  expect(canvasPixels).toBeLessThan(2_720_000);
  expect(errors).toEqual([]);
  samples.sort((a, b) => a - b);
  const diagnostics = {
    environment: 'GitHub Actions headless Chromium or local Playwright runner',
    durationMs: Math.round(samples.reduce((sum, delta) => sum + delta, 0)),
    canvasPixels,
    renderedFrames: samples.length,
    medianFrameMs: samples[Math.floor(samples.length * .5)],
    p95FrameMs: samples[Math.floor(samples.length * .95)],
    javaScriptHeapBytesBefore: heapBefore.usedSize,
    javaScriptHeapBytesAfter: heapAfter.usedSize,
    backingStorageBytesAfter: heapAfter.backingStorageSize,
    depthMeters: depth,
  };
  await mkdir(testInfo.outputDir, { recursive: true });
  await writeFile(testInfo.outputPath('chromium-render-metrics.json'), JSON.stringify(diagnostics, null, 2) + '\n');
  console.log('Chromium render metrics', JSON.stringify(diagnostics));
});

test('record real desktop and touch expeditions from drilling to sale', async ({ browser }, testInfo) => {
  const exportDir = join(testInfo.project.outputDir, 'gameplay');
  await mkdir(exportDir, { recursive: true });

  for (const mobile of [false, true]) {
    const viewport = mobile ? { width: 360, height: 640 } : { width: 1280, height: 720 };
    const context = await browser.newContext({
      baseURL: 'http://127.0.0.1:4173',
      locale: 'ru-RU',
      viewport,
      screen: viewport,
      isMobile: mobile,
      hasTouch: mobile,
      deviceScaleFactor: mobile ? 2 : 1,
      recordVideo: { dir: testInfo.outputPath('raw-video'), size: viewport },
    });
    const page = await context.newPage();
    const video = page.video();
    const errors = watchErrors(page);
    async function activate(control) {
      if (mobile) await page.locator(control).tap();
      else await page.locator(control).click();
    }

    try {
      await setSave(page, createState(42), { quality: 'high' });
      await start(page);
      await page.waitForTimeout(900);

      const direction = mobile
        ? touchJoystick(page, await context.newCDPSession(page))
        : keyboard(page, 'ArrowDown');
      await descend(page, direction, 36);
      await expect(page.locator('#cargo')).not.toHaveAttribute('aria-valuenow', '0');
      if (mobile) await activate('#scan');
      else await page.keyboard.press('KeyC');
      await expect(page.locator('#scan')).toHaveAttribute('aria-pressed', 'true');
      await page.waitForTimeout(950);

      await activate('#base');
      await page.waitForTimeout(500);
      await activate('[data-focus="auto-return"]');
      await expect.poll(() => readDepth(page)).toBe(0);
      await page.waitForTimeout(650);
      await activate('#base');
      const before = await readCredits(page);
      await activate('[data-focus="sell"]');
      await expect(page.getByRole('heading', { name: 'Рейс закрыт' })).toBeVisible();
      await expect.poll(() => readCredits(page)).toBeGreaterThan(before);
      await page.waitForTimeout(1150);
      expect(errors).toEqual([]);
    } finally { await context.close(); }

    await video.saveAs(join(exportDir, `${mobile ? 'mobile' : 'desktop'}-expedition.webm`));
  }
});
