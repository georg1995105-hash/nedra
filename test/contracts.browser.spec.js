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

async function mobileRun(browser, language, run, seed = 42) {
  const context = await browser.newContext({
    locale:language, viewport:{width:360,height:740}, isMobile:true, hasTouch:true,
  });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror',error => errors.push(error.message));
    await page.addInitScript(({key,encoded}) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key,encoded);
    },{key:SAVE_KEY,encoded:encodeSave(createState(seed))});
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
    await expect(page.locator('.paid-awards')).toContainText('+18 кр.');
    await expect(page.locator('.sale-lines dd')).toHaveText(['+89 кр.','+28 кр.','159 кр.']);
    await page.locator('[data-focus="sell"]').tap();
    await expect(page.locator('.paid-awards')).toContainText('+18 кр.');
    await expect(page.locator('.sale-lines dd')).toHaveText(['42 кр.','+89 кр.','+28 кр.','159 кр.']);
    await expect(page.locator('#dialog-content')).toContainText('Бур II доступен за 105 кр.');
    const saved = await readSave(page);
    expect(saved.credits).toBe(159);
    expect(saved.contracts.completed).toBe(1);
  });
});

test('first sale preview is a quote, not a transaction, and links to the correct upgrade', async ({browser}) => {
  await mobileRun(browser,'en-US',async page => {
    await drillTo(page,0,16);
    await expect(page.locator('#brief-detail')).toContainText('+28 cr.');
    await ascend(page);
    for (const width of [320,360]) {
      await page.setViewportSize({width,height:width === 320 ? 568 : 740});
      await page.locator('#base').tap();
      await expect(page.locator('.sale-lines dd')).toHaveText(['+71 cr.','+28 cr.','123 cr.']);
      await expect(page.locator('#dialog-content')).toContainText('Affordable after sale');
      expect((await readSave(page)).credits).toBe(24);
      if (width === 320) await page.locator('#close').tap();
    }
    await page.locator('[data-focus="sell"]').tap();
    await expect(page.locator('.sale-lines dd')).toHaveText(['24 cr.','+71 cr.','+28 cr.','123 cr.']);
    await expect(page.locator('[data-focus="suggested-contract"]')).toHaveCount(0);
    await expect(page.locator('[data-focus="workshop"]')).toHaveText('Workshop → Drill II');
    await page.locator('[data-focus="workshop"]').tap();
    const drill = page.locator('[data-focus="drill"]');
    await expect(drill).toBeFocused();
    expect((await readSave(page)).credits).toBe(123);
    await drill.tap();
    expect((await readSave(page)).credits).toBe(18);
  },1042);
});

test('granite leads to an optional sector; holding Up and reloading preserve the paid bonus exactly once', async ({browser}) => {
  test.setTimeout(100_000);
  await mobileRun(browser,'ru-RU',async page => {
    const tap = key => page.locator('[data-focus="'+key+'"]').tap();
    await drillTo(page,0,16);
    await ascend(page);
    await page.locator('#base').tap();
    await tap('sell');
    await expect(page.locator('[data-focus="leave"]')).toHaveText('К машине');
    await tap('workshop');
    await tap('drill');
    await page.locator('#close').tap();
    await drillTo(page,0,72);
    await page.locator('#base').tap();
    await tap('auto-return');
    await expect(page.locator('#base-label')).toHaveText('Остановить');
    for (const [width,height] of [[360,740],[320,568],[568,320]]) {
      await page.setViewportSize({width,height});
      expect(await page.locator('#base-label').evaluate(label=>{
        const range=document.createRange();
        range.selectNodeContents(label);
        const rect=range.getBoundingClientRect();
        const button=label.parentElement.getBoundingClientRect();
        return label.textContent==='Остановить' && range.getClientRects().length===1 &&
          rect.left>=button.left && rect.right<=button.right && button.left>=0 && button.right<=innerWidth;
      })).toBe(true);
    }
    await expect(page.locator('#depth')).toHaveText('0 м');
    await page.locator('#base').tap();
    await tap('sell');
    await expect(page.locator('.paid-awards')).toContainText('+55 кр.');
    const offer = page.locator('[data-focus="suggested-contract"]');
    await expect(offer).toHaveCount(1);
    await expect(page.locator('#dialog-content')).toContainText('+138 кр.');
    expect((await readSave(page)).contracts?.active ?? null).toBeNull();
    await offer.tap();
    const accepted=await readSave(page);
    expect(accepted.contracts.active).toMatchObject({kind:'sector',reward:138,target:24});
    await page.setViewportSize({width:360,height:740});
    for (let step=0; step<10; step++) {
      await page.keyboard.press('ArrowLeft');
      await page.waitForTimeout(330);
    }
    await drillTo(page,0,24);
    await expect(page.locator('#brief-title')).toHaveText('Цель достигнута');
    await page.keyboard.down('ArrowUp');
    try {
      await expect(page.locator('#depth')).toHaveText('0 м');
      await page.waitForTimeout(300);
      await expect(page.locator('#notice')).toContainText('+138 кр.');
    } finally { await page.keyboard.up('ArrowUp'); }
    await page.reload();
    await page.locator('#start').tap();
    await page.locator('#base').tap();
    await expect(page.locator('.paid-awards')).toContainText('+138 кр.');
    await tap('sell');
    await expect(page.locator('.paid-awards')).toContainText('+138 кр.');
    await expect(page.locator('.sale-lines dd')).toHaveText(['390 кр.','+39 кр.','429 кр.']);
    await tap('leave');
    await page.reload();
    await page.locator('#start').tap();
    await page.locator('#base').tap();
    await expect(page.locator('.paid-awards')).toHaveCount(0);
    const sold = await readSave(page);
    expect(sold.credits).toBe(429);
    expect(sold.contracts).toMatchObject({completed:1,active:null});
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
