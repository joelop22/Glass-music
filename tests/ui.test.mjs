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
 const calls=[];
 w.GlassNative={
  ready(){w.glassEvent('settings',{clientId:'a'.repeat(32),authorized:'true',syncEnabled:'true',mediaAccess:'false',packageName:'in.joel.glass',fingerprint:'TEST'});w.glassEvent('resume',{});},
  library(id,action,payload){const p=JSON.parse(payload);calls.push({action,p});Promise.resolve().then(()=>overrides[action]?overrides[action](p,w):w.GlassDemo.request(action,p)).then(data=>w.glassEvent('response',{id,data}),e=>w.glassEvent('response',{id,error:e.message}));},
  command(action,value){calls.push({action:'command',command:action,value});},
  pinWidget(kind){calls.push({action:'pinWidget',kind});},
  configure(){},connect(){},authorize(){},logout(){},enableMediaAccess(){},copyFingerprint(){},systemMediaSettings(){}
 };
 w.eval(['icons.js','core.js','demo.js','app.js'].map(file=>fs.readFileSync(path.join(root,file),'utf8')).join('\n;\n'));
 await wait(350);
 return {dom,w,calls,$:id=>w.document.getElementById(id),close:()=>dom.window.close()};
}
test('home and library render real response data without erasing legacy bookmarks',async()=>{
 const s=await screen();try{
  assert.match(s.$('home-playlists').textContent,/Malayalam favourites/);
  s.w.localStorage.setItem('glass.favourites','[{"uri":"spotify:track:1234567890123456789012","title":"Old favourite"}]');
  s.w.document.querySelector('nav [data-page="library"]').click();await wait(200);
  assert.match(s.$('library-results').textContent,/Blue Hour/);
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
 const s=await screen();try{s.$('pin-compact').click();s.$('pin-expanded').click();assert.deepEqual(s.calls.filter(x=>x.action==='pinWidget').map(x=>x.kind),['compact','expanded']);assert.match(s.$('widgets').textContent,/Spotify’s real playback session/);assert.equal(s.$('enable-media-access'),null);assert.match(s.$('widgets').textContent,/do not monitor playback in the background/);}finally{s.close();}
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
  s.$('home-recent').querySelectorAll('button')[1].click();await wait(30);
  const request=s.calls.findLast(c=>c.action==='playContext');
  assert.equal(request.p.uri,s.w.GlassDemo.tracks[1].uri);assert.equal(request.p.position,undefined);
 }finally{s.close();}
});
