import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
const root=path.resolve('app/src/main/assets');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function screen(overrides={}){
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const dom=new JSDOM(html,{url:'https://glass.local/',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window;w.scrollTo=()=>{};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 const calls=[];let nativeSleep={canExact:true};
 w.GlassNative={
  ready(){w.glassEvent('settings',{clientId:'a'.repeat(32),authorized:'true',syncEnabled:'true',mediaAccess:'false',packageName:'in.joel.glass',fingerprint:'TEST'});w.glassEvent('resume',{});},
  library(id,action,payload){const p=JSON.parse(payload);calls.push({action,p});Promise.resolve().then(()=>overrides[action]?overrides[action](p,w):w.GlassDemo.request(action,p)).then(data=>w.glassEvent('response',{id,data}),e=>w.glassEvent('response',{id,error:e.message,retryAfterMs:e.retryAfterMs||0}));},
  command(action,value){calls.push({action:'command',command:action,value});},
  sleepTimer(action,payload){const p=JSON.parse(payload);calls.push({action:'sleepTimer',operation:action,p});if(overrides.sleep){overrides.sleep(action,p,w);return;}if(action==='start')nativeSleep={active:true,mode:p.mode,canExact:true,remainingMs:(p.minutes||3)*60000};if(action==='cancel')nativeSleep={active:false,canExact:true,message:'Sleep timer canceled.'};if(action!=='access')w.glassEvent('sleep',nativeSleep);},
  pinWidget(kind){calls.push({action:'pinWidget',kind});},
  displayOptions(payload){calls.push({action:'displayOptions',p:JSON.parse(payload)});},standbyWindow(enabled){calls.push({action:'standbyWindow',enabled});},standbyDim(){},screenSaverSettings(){},configure(){},connect(){},authorize(){},logout(){},copyFingerprint(){},systemMediaSettings(){}
 };
 w.eval(['icons.js','core.js','display-core.js','demo.js','sleep-core.js','app.js','features.js','sleep.js'].map(file=>fs.readFileSync(path.join(root,file),'utf8')).join('\n;\n'));
 await wait(350);
 return {dom,w,calls,$:id=>w.document.getElementById(id),close:()=>dom.window.close()};
}
test('home and library render real response data without erasing legacy bookmarks',async()=>{
 const s=await screen();try{
  assert.match(s.$('home-playlists').textContent,/Malayalam favourites/);
  s.w.localStorage.setItem('glass.favourites','[{"uri":"spotify:track:1234567890123456789012","title":"Old favourite"}]');
  s.w.document.querySelector('nav [data-page="library"]').click();await wait(200);
  assert.match(s.$('library-results').textContent,/Malayalam favourites/);
  assert.match(s.w.localStorage.getItem('glass.favourites'),/Old favourite/);
 }finally{s.close();}
});
test('failed Spotify like stays unliked and presents the failure',async()=>{
 const s=await screen({contains:()=>[false],like:()=>{throw new Error('Spotify denied access.');}});try{
  const track=s.w.GlassDemo.tracks[0];s.w.glassEvent('player',{title:track.name,artist:'Aster Lane',uri:track.uri,paused:false,duration:248000});await wait(30);
  s.$('save-song').click();await wait(50);
  assert.equal(s.$('save-song').getAttribute('aria-pressed'),'false');assert.match(s.$('toast').textContent,/denied access/);
 }finally{s.close();}
});
test('confirmed Spotify like updates the heart only after server confirmation',async()=>{
 let finish;const s=await screen({contains:()=>[false],like:()=>new Promise(r=>{finish=r;})});try{
  s.w.glassEvent('player',{title:'Blue Hour',uri:s.w.GlassDemo.tracks[0].uri,paused:false});await wait(30);
  s.$('save-song').click();await wait(20);assert.equal(s.$('save-song').getAttribute('aria-pressed'),'false');assert.equal(s.$('save-song').disabled,true);
  finish({});await wait(30);assert.equal(s.$('save-song').getAttribute('aria-pressed'),'true');
 }finally{s.close();}
});
test('late search response cannot replace the newer query',async()=>{
 const s=await screen({search:async(p,w)=>{await wait(p.query==='older'?140:10);return {tracks:{items:[{...w.GlassDemo.tracks[0],name:p.query}],next:null}};}});try{
  s.w.document.querySelector('nav [data-page="search"]').click();
  s.$('query').value='older';s.$('search-form').dispatchEvent(new s.w.Event('submit',{cancelable:true}));
  s.$('query').value='newer';s.$('search-form').dispatchEvent(new s.w.Event('submit',{cancelable:true}));await wait(200);
  assert.match(s.$('search-results').textContent,/newer/);assert.doesNotMatch(s.$('search-results').textContent,/older/);
 }finally{s.close();}
});
test('playlist creation defaults to private and blocks duplicate submits',async()=>{
 let finish;const s=await screen({createPlaylist:p=>new Promise(r=>{finish=()=>r({id:'1234567890123456789012',name:p.name});})});try{
  s.$('create-playlist').click();s.$('playlist-name').value='Evening drive';const form=s.$('playlist-name').form;
  form.dispatchEvent(new s.w.Event('submit',{cancelable:true}));form.dispatchEvent(new s.w.Event('submit',{cancelable:true}));await wait(30);
  const calls=s.calls.filter(x=>x.action==='createPlaylist');assert.equal(calls.length,1);assert.equal(calls[0].p.public,false);
  finish();await wait(40);assert.match(s.$('toast').textContent,/created in Spotify/);
 }finally{s.close();}
});
test('widgets call native pinning and do not create a second media player',async()=>{
 const s=await screen();try{s.$('pin-basic').click();s.$('pin-compact').click();s.$('pin-expanded').click();assert.deepEqual(s.calls.filter(x=>x.action==='pinWidget').map(x=>x.kind),['basic','compact','expanded']);assert.match(s.$('widgets').textContent,/Spotify’s real playback session/);assert.equal(s.$('enable-media-access'),null);assert.match(s.$('widgets').textContent,/does not read your notifications/);}finally{s.close();}
});
test('remote metadata is rendered as text and insecure artwork is rejected',async()=>{
 const s=await screen();try{s.w.glassEvent('player',{uri:s.w.GlassDemo.tracks[0].uri,title:'<img src=x onerror=alert(1)>',artist:'<script>bad</script>',image:'javascript:alert(1)'});assert.equal(s.$('track-title').querySelector('img'),null);assert.match(s.$('track-title').textContent,/<img/);assert.ok(!s.$('full-art').querySelector('img')?.src.startsWith('javascript:'));}finally{s.close();}
});

test('back closes sheets and player before returning to home',async()=>{
 const s=await screen();try{
  s.$('mini-player').click();assert.equal(s.$('player').open,true);
  s.$('player-menu').click();assert.equal(s.$('sheet').open,true);
  assert.equal(s.w.glassBack(),true);assert.equal(s.$('sheet').open,false);assert.equal(s.$('player').open,true);
  assert.equal(s.w.glassBack(),true);assert.equal(s.$('player').open,false);
  s.w.document.querySelector('nav [data-page="search"]').click();assert.equal(s.w.glassBack(),true);assert.equal(s.$('home').hidden,false);
  assert.equal(s.w.glassBack(),false);
 }finally{s.close();}
});

test('playing a recent song preserves its URI rather than choosing playlist position zero',async()=>{
 const s=await screen();try{
  s.$('home-recent').querySelectorAll('.row-play')[1].click();await wait(30);
  const request=s.calls.findLast(c=>c.action==='playContext');
  assert.equal(request.p.uri,s.w.GlassDemo.tracks[1].uri);assert.equal(request.p.position,undefined);
 }finally{s.close();}
});

test('playlists fetch every page automatically and preserve duplicates and unavailable positions',async()=>{
 const s=await screen({playlistItems:(p,w)=>({items:p.offset===0?[{item:w.GlassDemo.tracks[0]},{item:null},{item:w.GlassDemo.tracks[0]}]:[{item:w.GlassDemo.tracks[1]}],total:4,next:p.offset===0?'more':null})});
 try{
  s.$('home-playlists').querySelector('.card').click();await wait(220);
  assert.deepEqual(s.calls.filter(x=>x.action==='playlistItems').map(x=>x.p.offset),[0,3]);
  assert.equal(s.$('collection-results').querySelectorAll('.row').length,3);
  assert.equal(s.$('collection-more'),null);assert.equal(s.$('library-more'),null);
  s.$('collection-results').querySelectorAll('.row-play')[2].click();await wait(20);
  assert.equal(s.calls.findLast(x=>x.action==='playContext').p.position,3);
 }finally{s.close();}
});
test('a failed automatic page keeps existing songs and provides retry without duplicates',async()=>{
 let fail=true;
 const s=await screen({playlistItems:(p,w)=>{if(p.offset>0&&fail)throw new Error('Connection interrupted');return {items:[{item:w.GlassDemo.tracks[p.offset?1:0]}],total:2,next:p.offset===0?'more':null};}});
 try{
  s.$('home-playlists').querySelector('.card').click();await wait(220);
  assert.equal(s.$('collection-results').querySelectorAll('.row').length,1);assert.match(s.$('collection-loading').textContent,/Connection interrupted/);
  fail=false;s.$('collection-loading').querySelector('button').click();await wait(60);
  assert.equal(s.$('collection-results').querySelectorAll('.row').length,2);assert.equal(s.$('collection-loading').hidden,true);
 }finally{s.close();}
});
test('accent slider persists the chosen hue and native preferences restore it',async()=>{
 const s=await screen();try{
  s.$('accent-hue').value='110';s.$('accent-hue').dispatchEvent(new s.w.Event('input'));await wait(100);
  assert.equal(s.w.document.documentElement.style.getPropertyValue('--hue'),'110');
  assert.equal(JSON.parse(s.w.localStorage.getItem('glass.display.v3')).hue,110);
  assert.equal(s.calls.findLast(x=>x.action==='displayOptions').p.hue,110);
  s.w.glassEvent('preferences',{hue:310,rotation:'portrait'});assert.equal(s.$('accent-hue').value,'310');assert.equal(s.w.document.body.classList.contains('portrait-player'),true);
  assert.equal(s.$('brand-home'),null);
 }finally{s.close();}
});
test('StandBy enters only with enabled charging conditions and exits when unplugged',async()=>{
 const s=await screen();try{
  s.$('standby-enabled').checked=true;s.$('standby-enabled').dispatchEvent(new s.w.Event('change'));
  s.w.glassEvent('environment',{foreground:true,charging:true,landscape:false,level:82});assert.equal(s.$('standby').open,false);
  s.w.glassEvent('environment',{foreground:true,charging:true,landscape:true,level:82});assert.equal(s.$('standby').open,true);assert.match(s.$('standby-charge').textContent,/82%/);
  s.w.glassEvent('environment',{foreground:true,charging:false,landscape:true,level:82});assert.equal(s.$('standby').open,false);
 }finally{s.close();}
});
test('profile shows Spotify recent history without inventing listening-hour totals',async()=>{
 const s=await screen();try{s.$('settings-button').click();assert.equal(s.$('profile').hidden,false);assert.equal(s.$('profile-name').textContent,'Joel');assert.match(s.$('profile-recent').textContent,/Blue Hour/);assert.match(s.$('profile').textContent,/does not share its official listening-time/);}finally{s.close();}
});

test('automatic playlist loading waits for Spotify rate limits and resumes the same page',async()=>{
 let limited=true;
 const s=await screen({playlistItems:(p,w)=>{if(p.offset>0&&limited){limited=false;const error=new Error('Spotify busy');error.retryAfterMs=30;throw error;}return {items:[{item:w.GlassDemo.tracks[p.offset?1:0]}],total:2,next:p.offset===0?'more':null};}});
 try{
  s.$('home-playlists').querySelector('.card').click();await wait(250);
  assert.deepEqual(s.calls.filter(x=>x.action==='playlistItems').map(x=>x.p.offset),[0,1,1]);
  assert.equal(s.$('collection-results').querySelectorAll('.row').length,2);assert.equal(s.$('collection-loading').hidden,true);
 }finally{s.close();}
});

test('late Web API polling cannot reverse the live SDK playback state',async()=>{
 let resolveCurrent;const s=await screen({current:()=>new Promise(resolve=>{resolveCurrent=resolve;})});try{
  s.w.glassEvent('connection',{status:'connected'});
  s.w.glassEvent('player',{title:'Live song',artist:'Live artist',uri:s.w.GlassDemo.tracks[1].uri,paused:false,position:42000,duration:200000});
  resolveCurrent({item:s.w.GlassDemo.tracks[0],is_playing:false,progress_ms:100,device:{name:'I2404'}});await wait(40);
  assert.equal(s.$('track-title').textContent,'Live song');assert.match(s.$('toggle').getAttribute('aria-label'),/Pause/i);assert.equal(s.$('output-label').textContent,'This phone');
 }finally{s.close();}
});
test('compact header follows navigation and liked songs load every page',async()=>{
 const s=await screen({liked:(p,w)=>({items:[{track:w.GlassDemo.tracks[p.offset?1:0]}],total:2,next:p.offset===0?'more':null})});try{
  assert.equal(s.$('settings-button').hidden,false);assert.equal(s.$('header-title').hidden,true);
  s.w.document.querySelector('nav [data-page="library"]').click();await wait(60);
  assert.equal(s.$('settings-button').hidden,true);assert.equal(s.$('create-playlist').hidden,false);assert.equal(s.$('header-title').textContent,'Your collection.');
  s.w.document.querySelector('#library-filters [data-kind="liked"]').click();await wait(100);
  assert.equal(s.$('collection-title').textContent,'Liked Songs');assert.equal(s.$('collection-results').querySelectorAll('.row').length,2);assert.equal(s.$('header-back').hidden,false);
  assert.deepEqual(s.calls.filter(c=>c.action==='liked').map(c=>c.p.offset),[0,1]);
 }finally{s.close();}
});

test('artist play controls send the artist URI and keep albums as a compact card rail',async()=>{
 const s=await screen();try{
  s.w.document.querySelector('nav [data-page="search"]').click();s.w.document.querySelector('#search-filters [data-type="artist"]').click();
  s.$('query').value='Aster';s.$('search-form').dispatchEvent(new s.w.Event('submit',{cancelable:true}));await wait(180);
  s.$('search-results').querySelector('.row-play').click();await wait(180);
  assert.equal(s.$('collection-results').className,'cards');assert.ok(s.$('collection-results').querySelectorAll('.card').length>0);
  s.$('collection-play').click();assert.equal(s.calls.findLast(c=>c.action==='command').value,'spotify:artist:'+s.w.GlassDemo.tracks[0].id);
 }finally{s.close();}
});

test('sleep duration starts natively and never uses a JavaScript pause timeout',async()=>{
 const s=await screen();try{
  s.$('sleep-button').click();s.w.document.querySelector('.sleep-presets [data-minutes="15"]').click();
  assert.equal(s.calls.findLast(x=>x.action==='sleepTimer'&&x.operation==='start').p.minutes,15);assert.equal(s.$('sheet').open,false);assert.equal(s.$('sleep-status').hidden,false);assert.match(s.$('sleep-summary').textContent,/15:00|14:59/);
  s.w.glassEvent('sleep',{active:true,mode:'duration',canExact:true,remainingMs:0});assert.match(s.$('sleep-countdown').textContent,/Pausing Spotify/);assert.equal(s.calls.filter(x=>x.action==='command').length,0);
 }finally{s.close();}
});
test('sleep permission and custom duration are validated before native start',async()=>{
 const s=await screen({sleep:(action,p,w)=>{if(action==='status')w.glassEvent('sleep',{canExact:false});}});try{
  s.$('sleep-button').click();s.w.document.querySelector('.sleep-presets button').click();assert.equal(s.calls.some(x=>x.action==='sleepTimer'&&x.operation==='start'),false);assert.match(s.$('toast').textContent,/Alarms & reminders/);
  s.w.glassEvent('sleep',{canExact:true});s.$('sleep-minutes').value='0';s.$('sleep-minutes').form.dispatchEvent(new s.w.Event('submit',{cancelable:true}));assert.equal(s.calls.some(x=>x.action==='sleepTimer'&&x.operation==='start'),false);assert.match(s.$('toast').textContent,/1–720/);
 }finally{s.close();}
});
test('end of track, cancellation and notification navigation use native timer state',async()=>{
 const s=await screen();try{
  s.w.glassEvent('player',{title:'Blue Hour',uri:s.w.GlassDemo.tracks[0].uri,paused:false});s.w.glassEvent('navigate',{screen:'sleep'});assert.equal(s.$('sheet').open,true);s.$('sleep-end-track').click();assert.equal(s.calls.findLast(x=>x.action==='sleepTimer'&&x.operation==='start').p.mode,'track');
  s.$('sleep-button').click();s.$('sleep-cancel').click();assert.equal(s.$('sleep-status').hidden,true);assert.equal(s.calls.findLast(x=>x.action==='sleepTimer').operation,'cancel');
 }finally{s.close();}
});
test('timer status updates cannot re-enable an unrelated playlist submit',async()=>{
 const s=await screen({createPlaylist:()=>new Promise(()=>{})});try{
  s.$('sleep-button').click();s.w.document.querySelector('.sleep-presets button').click();s.$('create-playlist').click();s.$('playlist-name').value='Night';s.$('playlist-name').form.dispatchEvent(new s.w.Event('submit',{cancelable:true}));await wait(20);const submit=s.$('playlist-name').form.querySelector('[type=submit]');assert.equal(submit.disabled,true);
  s.w.glassEvent('sleep',{active:true,mode:'duration',canExact:true,remainingMs:12000});assert.equal(submit.disabled,true);
 }finally{s.close();}
});
