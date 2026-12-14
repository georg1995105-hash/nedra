import { expect, test } from '@playwright/test';
import { createState } from '../src/core/game.js';
import { encodeSave, decodeSave, SAVE_KEY } from '../src/core/save.js';

async function readSave(page) {
  const raw = await page.evaluate(key=>localStorage.getItem(key),SAVE_KEY);
  return decodeSave(raw);
}
async function start(page) {
  await page.goto('/');
  await page.locator('#start').click();
  await expect(page.locator('#field')).toBeVisible();
}
async function enterBoard(page) {
  await page.locator('#base').click();
  await page.locator('[data-focus="contracts"]').click();
  await expect(page.getByRole('heading',{name:'Контракты',exact:true})).toBeVisible();
}

async function mobileRun(browser, language, run) {
  const context = await browser.newContext({
    locale:language, viewport:{width:360,height:740}, isMobile:true, hasTouch:true,
  });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror',error => errors.push(error.message));
    await page.addInitScript(({key,encoded}) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key,encoded);
    },{key:SAVE_KEY,encoded:encodeSave(createState(42))});
    await start(page);
    await run(page);
    expect(errors).toEqual([]);
  } finally { await context.close(); }
}

async function drillTo(page, from, to) {
  for (let depth=from+4;depth<=to;depth+=4) {
    await page.locator('.drive-down').tap();
    await expect(page.locator('#depth')).toHaveText(new RegExp('^'+depth+' '));
  }
}

async function ascend(page) {
  await page.locator('#base').tap();
  await page.locator('[data-focus="auto-return"]').tap();
  await expect(page.locator('#depth')).toHaveText(/^0 /);
}

test('a survey outlasts the first drill prompt and the sale separates awards from balance',async ({browser})=>{
  await mobileRun(browser,'ru-RU',async page=>{
    await enterBoard(page);
    await page.locator('[data-focus="contract-survey"]').tap();
    await page.locator('[data-focus="contract-leave"]').tap();
    const title = page.locator('#brief-title');
    await expect(title).toHaveText('Разведка · 0/20 м');
    await drillTo(page,0,16);
    await expect(title).toHaveText('Разведка · 16/20 м');
    await page.locator('#scan').tap();
    await drillTo(page,16,20);
    await expect(title).toHaveText('Цель достигнута');
    await expect(page.locator('#brief-detail')).toContainText('без эвакуации');
    await expect(page.locator('#brief-scan')).toBeHidden();
    await ascend(page);
    await expect(page.locator('#notice')).toContainText('+18 кр.');
    const brief = await page.locator('#brief').boundingBox();
    const notice = await page.locator('#notice').boundingBox();
    expect(notice.y).toBeGreaterThanOrEqual(brief.y+brief.height);
    await page.locator('#base').tap();
    await page.locator('[data-focus="sell"]').tap();
    await expect(page.locator('.sale-lines dd')).toHaveText(['42 кр.','+89 кр.','+28 кр.','159 кр.']);
    await expect(page.locator('#dialog-content')).toContainText('Бур II доступен за 105 кр.');
    const saved = await readSave(page);
    expect(saved.credits).toBe(159);
    expect(saved.contracts.completed).toBe(1);
  });
});

test('a delivery distinguishes unsold ore from credited progress across a reload',async ({browser})=>{
  await mobileRun(browser,'en-US',async page=>{
    await page.locator('#base').tap();
    await page.locator('[data-focus="contracts"]').tap();
    await page.locator('[data-focus="contract-haul"]').tap();
    await page.locator('[data-focus="contract-leave"]').tap();
    await drillTo(page,0,8);
    await expect(page.locator('#brief-detail')).toHaveText('Sold: 0 · On board: 3');
    await ascend(page);
    await page.locator('#base').tap();
    await page.locator('[data-focus="sell"]').tap();
    await expect(page.locator('#dialog-content')).toContainText('Earn another 17 cr. to buy Drill II.');
    await page.reload();
    await page.locator('#start').tap();
    await expect(page.locator('#brief-detail')).toHaveText('Sold: 3 · On board: 0');
    await drillTo(page,0,16);
    await expect(page.locator('#brief-title')).toHaveText('Order ready');
    await ascend(page);
    await page.locator('#base').tap();
    await page.locator('[data-focus="sell"]').tap();
    await expect(page.locator('.sale-lines dd')).toHaveText(['88 cr.','+29 cr.','+34 cr.','151 cr.']);
    expect((await readSave(page)).credits).toBe(151);
  });
});

test('lateral sector contract choices, scanner guidance, persistence, safe return and reward',async ({browser})=>{
  const context = await browser.newContext({locale:'ru-RU',viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try {
    await page.addInitScript(({key,encoded})=>{
      if (!localStorage.getItem(key)) localStorage.setItem(key,encoded);
    },{key:SAVE_KEY,encoded:encodeSave(createState(42))});
    await start(page);
    await enterBoard(page);
    for(const kind of ['survey','sector','haul','ore']) await expect(page.locator('[data-focus="contract-'+kind+'"]')).toBeVisible();
    await page.locator('[data-focus="contract-sector"]').click();
    await expect(page.getByText('Контракт принят.',{exact:true}).last()).toBeVisible();
    const accepted=await readSave(page);
    expect(accepted.contracts.active.kind).toBe('sector');
    await page.locator('#close').click();
    await page.locator('#scan').click();
    await expect(page.locator('#brief-scan')).toContainText('Сектор');
    await page.reload();
    await page.locator('#start').click();
    await enterBoard(page);
    expect((await readSave(page)).contracts.active.kind).toBe('sector');
    const stateAtBase=await readSave(page);
    const sector=stateAtBase.contracts.active;
    expect(sector.kind).toBe('sector');
    await page.locator('#close').click();
    const horizontal=sector.column<stateAtBase.x?'ArrowLeft':'ArrowRight';
    const steps=Math.abs(sector.column-stateAtBase.x);
    for(let index=0;index<steps;index++) {
      await page.keyboard.press(horizontal);
      await page.waitForTimeout(260);
    }
    await page.keyboard.down('ArrowDown');
    try {
      await expect.poll(()=>page.locator('#depth').evaluate(node=>Number(node.textContent.replace(/\D/g,'')))).toBeGreaterThanOrEqual(sector.target);
    } finally {await page.keyboard.up('ArrowDown');}
    await page.keyboard.down('ArrowUp');
    try {
      await expect.poll(()=>page.locator('#depth').evaluate(node=>Number(node.textContent.replace(/\D/g,'')))).toBe(0);
    } finally {await page.keyboard.up('ArrowUp');}
    await expect.poll(async()=> (await readSave(page)).contracts.completed).toBe(1);
    const state=await readSave(page);
    expect(state.contracts.active).toBeNull();
    expect(state.credits).toBe(24+sector.reward);
    expect(errors).toEqual([]);
  } finally {await context.close();}
});
