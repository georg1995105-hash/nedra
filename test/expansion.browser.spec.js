import {expect,test} from '@playwright/test';
import {createState,createGame} from '../src/core/game.js';
import {HEIGHT,HUB_X,WIDTH,tileAt,tileIndex} from '../src/core/world.js';
import {expeditionSites} from '../src/core/expeditions.js';
import {SAVE_KEY,encodeSave,decodeSave} from '../src/core/save.js';

test('expanded world on mobile: old equipment, lateral discovery, scanner, safe recovery and deep minerals',async({browser},testInfo)=>{
 const ctx=await browser.newContext({locale:'ru-RU',viewport:{width:390,height:844},deviceScaleFactor:2.5,isMobile:true,hasTouch:true});
 const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const state=createState(42);state.credits=100000;state.depthRecord=1200;state.soldTotal=100;
 state.upgrades={drill:20,motor:20,battery:20,cargo:20,scanner:20};
 const game=createGame(state);game.refill();
 await page.addInitScript(({key,data})=>{if(!localStorage.getItem(key))localStorage.setItem(key,data);localStorage.setItem('nedra.setting.quality','high')},{key:SAVE_KEY,data:encodeSave(state)});
 const read=async()=>decodeSave(await page.evaluate(k=>localStorage.getItem(k),SAVE_KEY));
 try{
  await page.goto('/');await page.locator('#start').click();await page.locator('#base').click();
  await expect(page.locator('[data-focus="drill"]').locator('..')).toContainText('20/32');
  await page.locator('[data-focus="drill"]').click();await expect.poll(async()=> (await read()).upgrades.drill).toBe(21);
  await expect(page.getByText('Экспедиции · 0/12',{exact:true})).toBeVisible();
  const newState=await read();const site=expeditionSites(newState.seed)[0];
  newState.x=site.x;newState.y=site.y-1;for(let y=1;y<site.y;y++)newState.removed[tileIndex(site.x,y)]=true;
  await page.evaluate(({key,data})=>localStorage.setItem(key,data),{key:SAVE_KEY,data:encodeSave(newState)});
  await page.reload();await page.locator('#start').click();
  await page.locator('#scan').click();await expect(page.locator('#brief-scan')).toContainText('Образец');
  await page.screenshot({path:testInfo.outputPath('expedition-marker.png'),scale:'device'});
  await page.keyboard.down('ArrowDown');await expect.poll(async()=> (await read()).expeditions?.[site.id]).toBe('sample');await page.keyboard.up('ArrowDown');
  await page.keyboard.down('ArrowUp');await expect.poll(async()=> (await read()).expeditions?.[site.id]).toBe('complete');await page.keyboard.up('ArrowUp');
  await page.locator('#log').click();await expect(page.getByText('Экспедиции · 1/12',{exact:true})).toBeVisible();
  const deep=await read();deep.depthRecord=(HEIGHT-1)*4;deep.upgrades.drill=32;deep.upgrades.motor=32;deep.upgrades.battery=32;
  deep.upgrades.cargo=32;deep.upgrades.scanner=32;createGame(deep).refill();
  deep.x=HUB_X;deep.y=HEIGHT-2;for(let y=1;y<=deep.y;y++)deep.removed[tileIndex(HUB_X,y)]=true;
  await page.evaluate(({key,data})=>localStorage.setItem(key,data),{key:SAVE_KEY,data:encodeSave(deep)});
  await page.reload();await page.locator('#start').click();await expect(page.locator('#region')).toHaveText('Глубинный горизонт');
  await page.keyboard.down('ArrowDown');await expect.poll(async()=> (await read()).discovered.opal).toBeGreaterThan(0);await page.keyboard.up('ArrowDown');
  await page.waitForTimeout(500);await page.screenshot({path:testInfo.outputPath('deep-horizon.png'),scale:'device'});
  expect(errors).toEqual([]);
 }finally{await ctx.close();}
});
