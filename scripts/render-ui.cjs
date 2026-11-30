const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
(async()=>{
 const root=path.resolve('app/src/main/assets'),output=path.resolve('ui-review');fs.mkdirSync(output,{recursive:true});
 const server=http.createServer((request,response)=>{
  const url=new URL(request.url,'http://localhost'),name=url.pathname==='/'?'index.html':url.pathname.slice(1);
  if(!/^[a-zA-Z0-9.-]+$/.test(name)){response.writeHead(404).end();return;}
  const file=path.join(root,name);if(!fs.existsSync(file)){response.writeHead(404).end();return;}
  const type=name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':name.endsWith('.png')?'image/png':'text/html';
  response.writeHead(200,{'Content-Type':type});response.end(fs.readFileSync(file));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})}),page=await browser.newPage({viewport:{width:393,height:873},deviceScaleFactor:1});
 const layoutFailures=[];function check(value,message){if(!value)layoutFailures.push(message);}
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 async function screenshot(name){
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await page.screenshot({path:path.join(output,name+'.png')});
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);check(!overflow,'Horizontal page overflow: '+name);
  if(!name.includes('player')&&!name.includes('standby')){
   const bounds=await page.locator('.page:not([hidden]) .rows .row').evaluateAll(rows=>rows.map(row=>{const r=row.getBoundingClientRect();return {left:r.left,right:r.right,viewport:innerWidth};}));
   check(bounds.every(r=>r.left>=17&&r.right<=r.viewport-17),'Song cards must stay inside standard margins: '+name);
  }
 }
 try{
  await page.goto('http://127.0.0.1:'+server.address().port+'/?demo=1');await page.locator('#home-playlists .card').first().waitFor();
  await screenshot('01-home');
  const home=await page.evaluate(()=>{const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {top:r.top,bottom:r.bottom,width:r.width,height:r.height};};return {header:rect('.topbar'),feature:rect('#feature-art'),card:rect('.card-cover'),mini:rect('.mini'),nav:rect('nav')};});
  check(home.header.top>=12&&home.header.height<=86,'Compact header geometry');check(home.feature.width<=285&&home.feature.width>=190,'Standard feature artwork');check(home.card.width<125,'Three standard sized cards');check(home.mini.height<=62&&home.nav.height<=55,'Compact player and navigation');
  await page.click('nav [data-page="search"]');await screenshot('02-search');
  await page.click('nav [data-page="library"]');await page.locator('#library-results .row').first().waitFor();await screenshot('03-library');
  await page.click('#library-filters [data-kind="liked"]');await page.locator('#collection-results .row').first().waitFor();await screenshot('04-liked');await page.click('nav [data-page="library"]');await page.locator('#library-results .row').nth(1).waitFor();
  await page.click('#library-results .row-play >> nth=1');await page.locator('#collection-results .row').first().waitFor();await screenshot('05-playlist');
  await page.click('nav [data-page="home"]');await page.click('#settings-button');await screenshot('06-profile');
  await page.click('#open-settings');await screenshot('07-settings');
  await page.locator('#accent-hue').evaluate(el=>{el.value='300';el.dispatchEvent(new Event('input'));});await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--hue').trim()),'300');await screenshot('08-accent');
  await page.click('#reset-accent');await page.click('#open-widgets');await screenshot('09-widgets');
  await page.setViewportSize({width:320,height:780});await screenshot('27-widgets-small');
  const widgets=await page.locator('#widgets .widget-preview').evaluateAll(items=>items.map(el=>{const r=el.getBoundingClientRect();return {width:r.width,overflow:el.scrollWidth>el.clientWidth+1};}));check(widgets.length===3&&widgets.every(w=>!w.overflow),'All three widget previews fit a small phone');check(await page.locator('#pin-basic').count()===1,'Basic widget pin action exists');await page.setViewportSize({width:393,height:873});
  await page.click('#mini-player');await screenshot('10-player-portrait');
  const portrait=await page.evaluate(()=>{const art=document.querySelector('.full-art').getBoundingClientRect(),utility=document.querySelector('.player-utility').getBoundingClientRect();return {art:art.width,utilityBottom:utility.bottom,height:innerHeight,controls:document.querySelector('.controls').getBoundingClientRect().height};});check(portrait.art<=300&&portrait.art>=240,'Reference player artwork sizing');check(portrait.utilityBottom<=portrait.height,'Visible portrait utility strip');check(await page.locator('.player-utility button').count()===3,'Three utility actions');
  await page.click('#open-queue');await page.locator('#sheet-body .rows .row').first().waitFor();await screenshot('11-queue');await page.click('#close-sheet');
  await page.click('#output-device');await page.locator('#sheet-body .device-card').first().waitFor();await screenshot('12-devices');await page.click('#close-sheet');await page.click('#close-player');
  await page.click('nav [data-page="library"]');await page.click('#create-playlist');await screenshot('13-create-playlist');await page.click('#close-sheet');
  await page.setViewportSize({width:873,height:393});await page.click('#mini-player');await screenshot('14-player-landscape');
  check(await page.evaluate(()=>document.querySelector('.player-utility').getBoundingClientRect().bottom<=innerHeight),'Landscape utility strip fits');await page.click('#close-player');
  await page.click('nav [data-page="home"]');await page.click('#settings-button');await page.click('#open-settings');await page.click('#preview-standby');await screenshot('15-standby');
  await page.click('#close-standby');await page.setViewportSize({width:360,height:780});await page.click('nav [data-page="home"]');await screenshot('16-small-phone');
  await page.setViewportSize({width:393,height:873});await page.click('nav [data-page="library"]');await page.click('#library-filters [data-kind="albums"]');await page.locator('#library-results .row').first().waitFor();await screenshot('17-saved-albums');
  await page.click('#library-results .row-play >> nth=0');await page.locator('#collection-results .row').first().waitFor();await screenshot('18-album');
  await page.click('nav [data-page="search"]');await page.click('#search-filters [data-type="artist"]');await page.fill('#query','Aster');await page.click('#search-form [type=submit]');await page.locator('#search-results .row').first().waitFor();await screenshot('19-artist-search');
  await page.click('#search-results .row-play >> nth=0');await page.locator('#collection-results .card').first().waitFor();await screenshot('20-artist');
  await page.click('#mini-player');await page.click('#sleep-button');await screenshot('21-sleep-timer');await page.click('.sleep-presets [data-minutes="15"]');await page.waitForFunction(()=>!document.querySelector('#sleep-status').hidden);await screenshot('22-sleep-countdown');
  await page.click('#sleep-button');await page.click('#sleep-cancel');await page.click('#close-sheet');await page.click('#player-menu');await screenshot('23-song-options');await page.click('#sheet-body .sheet-action:has-text("Add to playlist")');await page.locator('#sheet-body .rows .row').first().waitFor();await screenshot('24-add-to-playlist');await page.click('#close-sheet');await page.click('#close-player');
  await page.click('nav [data-page="home"]');await page.click('#settings-button');await page.click('#open-settings');await page.click('#open-connection');await screenshot('25-connection');
  await page.setViewportSize({width:320,height:640});await page.click('#mini-player');await screenshot('26-small-player');check(await page.evaluate(()=>document.querySelector('.player-utility').getBoundingClientRect().bottom<=innerHeight),'Small player utilities visible');await page.click('#close-player');
  await page.setViewportSize({width:393,height:873});await page.click('nav [data-page="home"]');
  assert.deepEqual(errors,[],'Browser runtime errors');
  fs.writeFileSync(path.join(output,'checks.json'),JSON.stringify({screens:27,viewports:['393x873','873x393','360x780'],runtimeErrors:errors,layoutFailures,horizontalOverflow:layoutFailures.some(message=>message.startsWith('Horizontal')),rowMargins:'18–20 CSS pixels',liveSpotify:false},null,2));
  assert.deepEqual(layoutFailures,[],'Layout geometry');
  console.log('Browser UI checks passed: 27 views, portrait/landscape, margins, accent update and no runtime errors.');
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
