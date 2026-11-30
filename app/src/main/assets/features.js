'use strict';
(() => {
 const D=GlassDisplay,KEY='glass.display.v3';
 let saved={};try{saved=JSON.parse(localStorage.getItem(KEY)||'{}');if(!('reduceEffects' in saved))saved.reduceEffects=localStorage.getItem('glass.lowEffects')==='true';}catch{}
 let preferences=D.preferences(saved),environment={foreground:true,charging:false,landscape:false,level:-1},dismissed=false,manualPreview=false,dimTimer=null,dimmed=false,swallowUntil=0,saveTimer=null;
 function call(method,...args){if(native&&typeof window.GlassNative[method]==='function'){window.GlassNative[method](...args);return true;}return false;}
 function apply(options,persist=false){
  preferences=D.preferences(options);
  document.documentElement.style.setProperty('--hue',String(preferences.hue));
  document.body.classList.toggle('low-effects',preferences.reduceEffects);
  document.body.classList.toggle('portrait-player',preferences.rotation==='portrait');
  $('accent-hue').value=preferences.hue;$('accent-hue').setAttribute('aria-valuetext',preferences.hue+' degrees');
  $('accent-label').textContent=preferences.hue===190?'Ice blue':'Accent · '+preferences.hue+'°';
  $('reduce-effects').setAttribute('aria-pressed',String(preferences.reduceEffects));$('reduce-effects').textContent=preferences.reduceEffects?'On':'Off';
  $('rotation-mode').value=preferences.rotation;$('standby-enabled').checked=preferences.standbyEnabled;$('night-dimming').checked=preferences.nightDimming;$('clock-style').value=preferences.clock24?'24':'12';$('screensaver-music').checked=preferences.screensaverMusic;
  try{localStorage.setItem(KEY,JSON.stringify(preferences));localStorage.setItem('glass.lowEffects',String(preferences.reduceEffects));}catch{}
  if(persist){clearTimeout(saveTimer);saveTimer=setTimeout(()=>call('displayOptions',JSON.stringify(preferences)),80);}
  if(!preferences.standbyEnabled&&!manualPreview)closeStandby(false);
  evaluate();if($('standby').open)touchStandby();
 }
 function update(option,value){apply({...preferences,[option]:value},true);}
 function tickStandby(){
  if(!$('standby').open)return;
  const now=new Date();$('standby-clock').textContent=now.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',hour12:!preferences.clock24});
  $('standby-date').textContent=now.toLocaleDateString([],{weekday:'short',day:'numeric',month:'short'});
  $('standby-charge').textContent=environment.level>=0?(environment.charging?'Charging · ':'Battery · ')+environment.level+'%':(manualPreview?'Preview · battery unavailable':'Battery status unavailable');
  $('standby-mode').textContent=manualPreview?'StandBy preview':'StandBy';
  $('standby-title').textContent=player.title||'Your music, closer.';$('standby-artist').textContent=player.artist||'Play a song in GLASS';
  if($('standby-art').dataset.image!==(player.image||'')){$('standby-art').replaceChildren(cover(player.image||'','art-fill'));$('standby-art').dataset.image=player.image||'';}
  setIcon($('standby-toggle'),player.paused?'play':'pause');
  $('standby-toggle').setAttribute('aria-label',player.paused?'Play':'Pause');
  $('standby-progress').value=player.duration?Math.min(100,100*(player.position||0)/player.duration):0;
  $('standby-elapsed').textContent=C.formatTime(player.position);$('standby-duration').textContent=C.formatTime(player.duration);
 }
 function touchStandby(){
  if(!$('standby').open)return;clearTimeout(dimTimer);dimmed=false;$('standby').classList.remove('standby-dim');call('standbyDim',false);
  if(preferences.nightDimming)dimTimer=setTimeout(()=>{if(!$('standby').open)return;dimmed=true;$('standby').classList.add('standby-dim');call('standbyDim',true);},10000);
 }
 function openStandby(previewMode=false){
  if($('standby').open)return;manualPreview=previewMode;
  $('standby').showModal();call('standbyWindow',true);tickStandby();touchStandby();
 }
 function closeStandby(byUser=true){
  if(byUser)dismissed=true;
  clearTimeout(dimTimer);dimmed=false;manualPreview=false;
  $('standby').classList.remove('standby-dim');if($('standby').open)$('standby').close();
  call('standbyWindow',false);
 }
 function evaluate(){if(D.shouldStandby(preferences,environment,dismissed))openStandby(false);else if(!manualPreview&&$('standby').open)closeStandby(false);}
 window.closeStandby=closeStandby;
 $('accent-hue').oninput=()=>update('hue',Number($('accent-hue').value));$('reset-accent').onclick=()=>update('hue',190);
 $('reduce-effects').onclick=()=>update('reduceEffects',!preferences.reduceEffects);
 $('rotation-mode').onchange=()=>update('rotation',$('rotation-mode').value);
 $('standby-enabled').onchange=()=>{dismissed=false;update('standbyEnabled',$('standby-enabled').checked);};
 $('night-dimming').onchange=()=>update('nightDimming',$('night-dimming').checked);
 $('clock-style').onchange=()=>update('clock24',$('clock-style').value==='24');
 $('screensaver-music').onchange=()=>update('screensaverMusic',$('screensaver-music').checked);
 $('screensaver-settings').onclick=()=>{if(!call('screenSaverSettings'))toast('Charging screensavers are configured in Android Settings on your phone.');};
 $('preview-standby').onclick=()=>openStandby(true);$('close-standby').onclick=()=>closeStandby(true);
 $('standby').addEventListener('cancel',event=>{event.preventDefault();closeStandby(true);});
 $('standby').addEventListener('pointerdown',event=>{if(dimmed){swallowUntil=Date.now()+600;event.preventDefault();event.stopImmediatePropagation();}touchStandby();},true);
 $('standby').addEventListener('click',event=>{if(Date.now()<swallowUntil){event.preventDefault();event.stopImmediatePropagation();}},true);
 $('standby-previous').onclick=()=>command('previous');$('standby-toggle').onclick=()=>command('toggle');$('standby-next').onclick=()=>command('next');
 const previousEvent=window.glassEvent;
 window.glassEvent=(type,data)=>{
  previousEvent(type,data);
  if(type==='preferences'){if(data.configured===false)apply(preferences,true);else apply(data);}
  if(type==='environment'){
   if(!data.charging||!data.landscape||data.charging!==environment.charging||data.landscape!==environment.landscape)dismissed=false;
   environment={...environment,...data};
   if(!environment.foreground){closeStandby(false);return;}evaluate();tickStandby();
  }
  if(type==='player'||type==='media'||type==='artwork')tickStandby();
  if(type==='logout')closeStandby(false);
 };
 document.addEventListener('visibilitychange',()=>{if(document.hidden)closeStandby(false);});
 apply(preferences);renderProfile();
 setInterval(tickStandby,500);
 if(native)call('ready');
})();
