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
