'use strict';
const $=id=>document.getElementById(id), C=GlassCore;
const native=typeof window.GlassNative!=='undefined';
const preview=!native&&new URLSearchParams(location.search).has('demo');
let seq=0,view='home',previousView='library',authorized=false,syncEnabled=false,connected=false,profile=null;
let player={paused:true,position:0,duration:0,repeat:0,shuffle:false},tick=Date.now(),lastUri='',heartBusy=false;
let playlistsCache=[],recentCache=[],homeBusy=false,refreshAt=0,homeFilter='all';
let libraryKind='playlists',libraryOffset=0,libraryVersion=0,libraryBusy=false;
let searchType='track',searchOffset=0,searchVersion=0,searchItems=[];
let collection=null,collectionOffset=0,collectionVersion=0,collectionItems=[];
const requests=new Map(),liked=new Map(),editableIds=new Set();
let accountGeneration=0,clientKey='';
let bookmarks=[];try{bookmarks=JSON.parse(localStorage.getItem('glass.favourites')||'[]');if(!Array.isArray(bookmarks))bookmarks=[];}catch{}
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').hidden=true,7000);}
function setIcon(element,name){element.replaceChildren(icon(name));}
function bridge(method,...args){if(!native){toast('This is a design preview. Spotify connection works inside the Android app.');return false;}window.GlassNative[method](...args);return true;}
function api(action,payload={}){
 if(preview)return GlassDemo.request(action,payload);
 if(!native)return Promise.reject(new Error('Connect Spotify in the Android app to use your library.'));
 return new Promise((resolve,reject)=>{
  const id=String(++seq),timer=setTimeout(()=>{requests.delete(id);reject(new Error(action==='createPlaylist'?'Request timed out. Check Spotify before creating this playlist again.':'Spotify took too long. Check your connection and retry.'));},60000);
  requests.set(id,{resolve,reject,timer});window.GlassNative.library(id,action,JSON.stringify(payload));
 });
}
function empty(target,message){const el=document.createElement('div');el.className='empty';el.textContent=message;target.replaceChildren(el);}
function cover(src,className='row-art'){
 const box=document.createElement('span');box.className=className;const url=C.safeImage(src);
 if(url){const image=document.createElement('img');image.src=url;image.alt='';image.loading='lazy';image.referrerPolicy='no-referrer';image.onerror=()=>box.replaceChildren(icon('music'));box.append(image);}else box.append(icon('music'));
 return box;
}
function node(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;}
function updateHeader(name){
 const home=name==='home',collectionPage=name==='collection';document.body.dataset.view=name;
 $('settings-button').hidden=!home;$('greeting').hidden=!home;$('home-label').hidden=!home;
 $('header-title').hidden=home||collectionPage;$('header-title').textContent=({search:'Search.',library:'Your collection.',profile:'Profile.',settings:'Settings.',widgets:'Widgets.',connection:'Connection.'})[name]||'';
 $('header-back').hidden=['home','search','library'].includes(name);
 $('open-settings').hidden=name!=='profile';$('open-widgets').hidden=name!=='settings';
 $('create-playlist').hidden=name!=='library';$('library-search').hidden=name!=='library';$('collection-menu').hidden=!collectionPage;
}
function filterLibrary(){const query=$('library-query').value.trim().toLocaleLowerCase();$('library-results').querySelectorAll('.row').forEach(row=>row.hidden=!!query&&!row.textContent.toLocaleLowerCase().includes(query));}
function page(name){
 if(name!==view){libraryVersion++;searchVersion++;collectionVersion++;}
 view=name;updateHeader(name);document.querySelectorAll('.page').forEach(p=>p.hidden=p.id!==name);
 document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.page===name||(name==='collection'&&b.dataset.page==='library')));
 window.scrollTo(0,0);
 if(name==='home')refreshHome();if(name==='library')loadLibrary();if(name==='profile'){renderProfile();refreshHome();}
}
function row(item,{onClick=selectItem,menu=true,manage=false,compact=false,numbered=false}={}){
 const el=node('div','row'+(liked.get(item.uri)?' saved':'')+(compact?' compact-row':'')+(item.type==='liked'?' liked-entry':'')+(numbered?' album-row':''));el.dataset.uri=item.uri||'';if(item.uri===player.uri)el.classList.add('current-row');
 const play=node('button','row-play');play.setAttribute('aria-label',(item.type==='track'?'Play ':'Open ')+item.title);
 const text=node('span','row-info');text.append(node('strong','',item.title),node('small','',item.artist||'Spotify'));
 const artwork=cover(item.image);if(item.type==='liked'){artwork.classList.add('liked-art');artwork.replaceChildren(icon('heart'));}if(numbered)play.append(node('span','track-number',String((item.position||0)+1)),text);else play.append(artwork,text);if(item.duration&&!compact)play.append(node('span','row-end',C.formatTime(item.duration)));
 if(compact)play.append(icon('chevron'));play.onclick=()=>onClick(item);el.append(play);
 if(item.type==='track'&&liked.has(item.uri)&&!compact){const h=node('button','icon-button row-heart');h.dataset.uri=item.uri;h.setAttribute('aria-label','Toggle Spotify Liked Song');h.setAttribute('aria-pressed',String(!!liked.get(item.uri)));h.append(icon('heart'));h.onclick=()=>toggleLike(item);el.append(h);}
 if(menu){const b=node('button','icon-button');b.setAttribute('aria-label','Options for '+item.title);b.append(icon('more'));b.onclick=()=>item.type==='track'?songMenu(item,manage):collectionOptions(item);el.append(b);}
 return el;
}
function rows(target,items,options={},append=false){if(!append)target.replaceChildren();items.forEach(item=>target.append(row(item,options)));}
function cards(target,items,append=false){if(!append)target.replaceChildren();if(!items.length){empty(target,authorized?'Your music will appear here after you listen or save a playlist.':'Connect Spotify to bring your music here.');return;}items.forEach(item=>{const button=node('button','card');button.append(cover(item.image,'card-cover'),node('strong','',item.title),node('small','',item.type==='playlist'?'Playlist':item.artist));button.onclick=()=>selectItem(item);target.append(button);});}
function shortcut(item){
 const b=node('button','shortcut'),art=node('span','shortcut-art'),name=item.title.toLowerCase();
 const symbol=item.type==='liked'?'heart':/favou?rites/.test(name)?'star':/queen/.test(name)?'crown':/ride|80/.test(name)?'cassette':/drive/.test(name)?'car':'music';
 art.append(icon(symbol));b.append(art,node('strong','',item.title));b.onclick=()=>item.type==='liked'?openLiked():selectItem(item);return b;
}
function renderFeature(){
 const item=player.uri?player:recentCache[0];
 $('feature-title').textContent=item?.title||'Your next favourite awaits';$('feature-artist').textContent=item?.artist||'Connect Spotify to listen';
 const image=item?.image||'';if($('feature-cover').dataset.image!==image){$('feature-cover').dataset.image=image;$('feature-cover').replaceChildren(cover(image,'art-fill'));}
 setIcon($('feature-toggle'),player.uri&&!player.paused?'pause':'play');$('feature-toggle').setAttribute('aria-label',player.uri&&!player.paused?'Pause':'Play');
}
function renderHome(){
 $('connect-card').hidden=authorized&&syncEnabled;$('home-connect').textContent=authorized?'Enable Spotify sync':'Connect Spotify';$('connect-card').querySelector('h2').textContent=authorized?'Bring your library into sync.':'Make yourself at home.';$('connect-card').querySelector('p').textContent=authorized?'Enable Spotify likes, playlist editing and queue controls.':'Bring your Spotify music into a calmer space.';
 $('shortcuts').replaceChildren();cards($('home-playlists'),homeFilter==='music'?C.dedupe(recentCache.map(t=>t.albumUri?{type:'album',id:t.albumId,uri:t.albumUri,title:t.albumTitle,artist:t.artist,image:t.image}:null).filter(Boolean)):playlistsCache.slice(0,8));
 document.querySelectorAll('#genre-grid button').forEach((button,i)=>{const patterns=[/malayalam/i,/rock|guitar/i,/acoustic|guitar|slow/i,/night|evening/i];const matched=playlistsCache.find(item=>patterns[i].test(item.title));const image=C.safeImage(matched?.image||recentCache[i]?.image);if(image)button.style.backgroundImage='linear-gradient(transparent,#000b),url('+JSON.stringify(image)+')';});$('recent-strip').replaceChildren();recentCache.slice(0,3).forEach(item=>{const button=node('button');button.setAttribute('aria-label','Play '+item.title);button.append(cover(item.image));button.onclick=()=>playTrack(item);$('recent-strip').append(button);});
 rows($('home-recent'),recentCache.slice(0,2),{menu:false,compact:true});$('home-recent').hidden=homeFilter==='playlists';$('view-recent').parentElement.hidden=homeFilter==='playlists';renderFeature();
}
async function refreshHome(force=false){
 renderHome();if(!authorized||homeBusy||(!force&&Date.now()-refreshAt<30000))return;homeBusy=true;const epoch=accountGeneration;
 const result=await Promise.allSettled([api('playlists'),api('recent'),api('profile')]);
 if(!authorized||epoch!==accountGeneration){homeBusy=false;return;}
 const errors=[];
 if(result[0].status==='fulfilled')playlistsCache=(result[0].value.items||[]).filter(Boolean).map(p=>C.collectionItem(p));else errors.push(result[0].reason.message);
 if(result[1].status==='fulfilled')recentCache=C.dedupe((result[1].value.items||[]).filter(x=>x.track).map(x=>({...C.trackItem(x.track),context:x.context?.uri||'',playedAt:x.played_at||''})));else errors.push(result[1].reason.message);
 if(result[2].status==='fulfilled'){profile=result[2].value;const first=profile.display_name?.trim().split(/\s+/)[0]||'Joel';$('settings-button').textContent=first[0].toUpperCase();greeting(first);}
 refreshAt=Date.now();homeBusy=false;$('home-message').textContent=errors.length?errors[0]:'';renderHome();renderProfile();
}
function greeting(name='Joel'){$('greeting').textContent='Listen.';$('settings-button').setAttribute('aria-label','Open '+name+'’s profile');}
async function selectItem(item){
 if(item.type==='track'||(!item.type&&item.uri?.startsWith('spotify:track:'))){playTrack(item);return;}
 if(item.type==='liked'){openLiked();return;}
 if(item.type==='artist'){openArtist(item);return;}
 openCollection(item);
}
function showPlayer(){if(!$('player').open)$('player').showModal();updatePlayer();}
async function playTrack(item){
 if(preview){player={...player,...item,paused:false,position:0};connected=true;lastUri='';updatePlayer();showPlayer();return;}
 if(item.context?.match(/^spotify:(album|playlist):/)){
  try{await api('playContext',{context:item.context,...(Number.isInteger(item.position)?{position:item.position}:{uri:item.uri})});showPlayer();refreshCurrent();}catch(e){toast(e.message);}return;
 }
 if(bridge('command','play',item.uri))showPlayer();
}
async function refreshCurrent(){
 if(!authorized)return;
 try{const data=await api('current');if(data.item){if(connected&&!preview){player={...player,device:data.device?.name||player.device,context:data.context?.uri||''};updatePlayer();return;}const item=C.trackItem(data.item);player={...player,...item,paused:!data.is_playing,position:data.progress_ms||0,shuffle:!!data.shuffle_state,repeat:data.repeat_state==='track'?2:data.repeat_state==='context'?1:0,context:data.context?.uri||'',device:data.device?.name||'This phone'};tick=Date.now();updatePlayer();}}catch(e){/* Connection errors have their own visible surface. */}
}
function updatePlayer(){
 const p=player;document.querySelectorAll('.widget-preview-title').forEach(el=>el.textContent=p.title||'Your music, closer.');document.querySelectorAll('.widget-preview-artist').forEach(el=>el.textContent=p.artist||'Connect Spotify in GLASS');document.querySelectorAll('.widget-preview-play').forEach(el=>setIcon(el,p.paused?'play':'pause'));document.querySelector('.widget-preview-progress').style.setProperty('--fill',(p.duration?Math.min(100,100*(p.position||0)/p.duration):0)+'%');$('track-title').textContent=p.title||'Nothing playing yet';$('track-artist').textContent=p.artist||'Find something you love.';
 $('mini-title').textContent=p.title||'Your next favourite awaits';$('mini-artist').textContent=p.artist||'Connect Spotify to listen';
 document.querySelectorAll('.queue-toggle').forEach(el=>{setIcon(el,p.paused?'play':'pause');el.setAttribute('aria-label',p.paused?'Play':'Pause');});setIcon($('toggle'),p.paused?'play':'pause');setIcon($('mini-toggle'),p.paused?'play':'pause');
 $('toggle').setAttribute('aria-label',p.paused?'Play':'Pause');$('progress').max=p.duration||1;
 if(document.activeElement!==$('progress'))$('progress').value=p.position||0;
 $('progress').style.setProperty('--fill',(p.duration?Math.min(100,100*(p.position||0)/p.duration):0)+'%');
 $('duration').textContent=C.formatTime(p.duration);$('elapsed').textContent=C.formatTime(p.position);
 $('mini-progress').style.width=(p.duration?Math.min(100,100*(p.position||0)/p.duration):0)+'%';
 $('shuffle').setAttribute('aria-pressed',String(!!p.shuffle));$('repeat').setAttribute('aria-pressed',String(!!p.repeat));$('repeat').setAttribute('aria-label',p.repeat===2?'Repeat one song':p.repeat===1?'Repeat playlist':'Repeat off');
 $('output-label').textContent=/^(i2404|this phone)$/i.test(p.device||'')?'This phone':p.device||'This phone';
 const context=collection&&collection.uri===p.context?collection.title:playlistsCache.find(x=>x.uri===p.context)?.title;$('player-context').textContent=context?'FROM '+context:'NOW PLAYING';
 if(p.uri!==lastUri){lastUri=p.uri;renderArtwork(p.image||'');if(p.uri?.startsWith('spotify:track:'))checkLike(p.uri);}
 else if(p.image&&$('full-art').dataset.image!==p.image)renderArtwork(p.image);
 document.querySelectorAll('.row[data-uri]').forEach(el=>el.classList.toggle('current-row',!!p.uri&&el.dataset.uri===p.uri));renderFeature();updateHeart();
}
function renderArtwork(image){document.querySelectorAll('.widget-preview-art').forEach(el=>el.replaceChildren(cover(image,'art-fill')));document.documentElement.style.setProperty('--art-url',C.safeImage(image)?'url('+JSON.stringify(C.safeImage(image))+')':'none');const full=$('full-art');full.dataset.image=image;full.replaceChildren(cover(image,'art-fill'));$('mini-art').replaceChildren(cover(image,'art-fill'));}
async function checkLike(uri){try{const data=await api('contains',{uri});liked.set(uri,!!data[0]);if(player.uri===uri)updateHeart();}catch{if(player.uri===uri)updateHeart();}}
function updateHeart(){document.querySelectorAll('.row-heart').forEach(h=>{h.disabled=heartBusy;h.setAttribute('aria-pressed',String(!!liked.get(h.dataset.uri)));});const saved=!!liked.get(player.uri);$('save-song').setAttribute('aria-pressed',String(saved));$('save-song').setAttribute('aria-label',saved?'Remove from Spotify Liked Songs':'Like in Spotify');$('save-song').disabled=heartBusy||!player.uri;}
async function toggleLike(item){
 if(heartBusy)return;if(!syncEnabled&&!preview){toast('Enable Spotify sync in Settings to save songs to your account.');return;}
 const uri=item.uri;if(!uri?.startsWith('spotify:track:')){toast('Play a Spotify song first.');return;}
 heartBusy=true;updateHeart();
 try{let saved=liked.get(uri);if(saved===undefined){saved=!!(await api('contains',{uri}))[0];}await api(saved?'unlike':'like',{uri});liked.set(uri,!saved);toast(saved?'Removed from Spotify Liked Songs.':'Saved to Spotify Liked Songs.');if(view==='library'&&libraryKind==='liked')loadLibrary();if(view==='collection'&&collection?.type==='liked')await loadCollection();}
 catch(e){toast(e.message);}finally{heartBusy=false;updateHeart();}
}
let searchHistory=[];try{const history=JSON.parse(localStorage.getItem('glass.searches')||'[]');if(Array.isArray(history))searchHistory=history.filter(x=>typeof x==='string').slice(0,6);}catch{}
function saveSearches(){try{localStorage.setItem('glass.searches',JSON.stringify(searchHistory));}catch{}}
function rememberSearch(query){searchHistory=[query,...searchHistory.filter(x=>x!==query)].slice(0,6);saveSearches();renderSearches();}
function renderSearches(){
 const target=$('recent-searches');target.replaceChildren();
 if(!searchHistory.length){target.append(node('p','muted','Your recent searches will appear here.'));return;}
 for(const query of searchHistory){const button=node('button','recent-query glass');button.append(icon('search'),node('span','',query));button.onclick=()=>{$('query').value=query;search();};target.append(button);}
}
function setLibraryKind(kind){if(kind==='liked'){openLiked();return;}libraryKind=kind;document.querySelectorAll('#library-filters button').forEach(b=>b.classList.toggle('active',b.dataset.kind===kind));loadLibrary();}
async function allPages(action,payload={},options={}){
 const gathered=[];let offset=0;
 while(offset<=100000){
  if(options.valid&&!options.valid())return gathered;
  let data;
  for(let attempt=0;;attempt++){
   try{data=await api(action,{...payload,offset});break;}
   catch(error){
    if(!error.retryAfterMs||attempt>=3)throw error;
    const until=Date.now()+Math.min(3600000,error.retryAfterMs);
    while(Date.now()<until){if(options.valid&&!options.valid())return gathered;if(options.onWait)options.onWait(until-Date.now());await new Promise(resolve=>setTimeout(resolve,Math.min(1000,Math.max(1,until-Date.now()))));}
   }
  }
  if(options.valid&&!options.valid())return gathered;
  const raw=data.items||[];gathered.push(...raw);
  if(options.onPage)options.onPage(raw,offset,data,gathered.length);
  if(!data.next)return gathered;
  if(!raw.length)throw new Error('Spotify returned an incomplete page. Please retry.');
  offset+=raw.length;
  await new Promise(resolve=>setTimeout(resolve,0));
 }
 throw new Error('This collection exceeds the supported Spotify page range.');
}
function loadingStatus(element,count,total,kind='songs'){
 element.hidden=false;element.textContent='Loading '+kind+' · '+count+(Number.isFinite(total)?' of '+total:'');
}
function retryStatus(element,error,retry){
 element.hidden=false;element.replaceChildren(node('span','',error));
 const button=node('button','text-button','Retry');button.onclick=retry;element.append(button);
}
function renderProfile(){
 if(!$('profile-name'))return;
 $('profile-name').textContent=profile?.display_name||'Your Spotify account';
 $('profile-account').textContent=authorized?'Connected to Spotify':'Connect your account in Settings';
 $('profile-sync').textContent=authorized?(syncEnabled?'Library sync enabled':'Enable library sync'):'Not connected';
 $('profile-updated').textContent=refreshAt?'Updated '+new Date(refreshAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}):'';
 const avatar=$('profile-avatar'),image=C.safeImage(profile?.images?.[0]?.url||'');
 avatar.replaceChildren();if(image){const img=document.createElement('img');img.src=image;img.alt='';img.referrerPolicy='no-referrer';avatar.append(img);}else avatar.textContent=(profile?.display_name||'J').charAt(0).toUpperCase();
 $('settings-profile-name').textContent=profile?.display_name||'Your profile';$('settings-profile-status').textContent=authorized?'Connected to Spotify':'Connect Spotify';rows($('profile-recent'),recentCache.slice(0,20),{menu:false});if(!recentCache.length)empty($('profile-recent'),authorized?'Spotify has no recent tracks to show yet.':'Connect Spotify to see your recent listening.');
}
async function loadLibrary(){
 const version=++libraryVersion,epoch=accountGeneration,kind=libraryKind;
 const valid=()=>version===libraryVersion&&view==='library'&&epoch===accountGeneration;
 libraryBusy=true;libraryOffset=0;const status=$('library-loading');status.hidden=true;
 $('library-description').textContent=kind==='bookmarks'?'Bookmarks from the original GLASS app. Use song options to save them to Spotify.':kind==='liked'?'Your Spotify Liked Songs.':kind==='albums'?'Saved albums from Spotify.':'Saved playlists from Spotify.';
 if(kind==='bookmarks'){rows($('library-results'),bookmarks.map(x=>({...x,type:'track'})));if(!bookmarks.length)empty($('library-results'),'No device bookmarks. Your Spotify Liked Songs are in the first tab.');libraryBusy=false;return;}
 empty($('library-results'),'Loading your Spotify library…');let first=true;
 try{
  await allPages(kind==='liked'?'liked':kind==='albums'?'albums':'playlists',{}, {valid,onWait(ms){status.hidden=false;status.textContent='Spotify rate limit · Retrying in '+Math.ceil(ms/1000)+'s';},onPage(raw,offset,data,count){
   const items=kind==='liked'?raw.filter(x=>x.track).map(x=>{const t=C.trackItem(x.track);liked.set(t.uri,true);return t;}):kind==='albums'?raw.filter(x=>x.album).map(x=>C.collectionItem(x.album,'album')):raw.filter(Boolean).map(p=>C.collectionItem(p));
   if(first&&kind==='playlists')items.unshift({type:'liked',title:'Liked Songs',artist:'Saved songs',uri:'glass:liked'});
   rows($('library-results'),items,{menu:true},!first);first=false;filterLibrary();libraryOffset=count;loadingStatus(status,count,data.total,kind==='liked'?'songs':'playlists');
  }});
  if(!valid())return;status.hidden=true;
  if(!libraryOffset&&kind!=='playlists')empty($('library-results'),kind==='liked'?'Like a song to keep it here, in Spotify and GLASS.':'Save an album in Spotify to keep it here.');
 }catch(error){if(valid())retryStatus(status,error.message,()=>loadLibrary());}finally{if(version===libraryVersion)libraryBusy=false;}
}
async function search(append=false){
 const query=$('query').value.trim();if(!query)return;$('search-discovery').hidden=true;rememberSearch(query);const version=++searchVersion;if(!append){searchOffset=0;searchItems=[];empty($('search-results'),'Searching Spotify…');}$('search-more').hidden=true;
 try{const data=await api('search',{query,type:searchType,offset:searchOffset});if(version!==searchVersion||view!=='search')return;const dataPage=data[searchType==='track'?'tracks':searchType==='album'?'albums':'artists']||{};
  const items=(dataPage.items||[]).filter(Boolean).map(x=>searchType==='track'?C.trackItem(x):C.collectionItem(x,searchType));searchItems.push(...items);rows($('search-results'),items,{menu:searchType==='track'},append);searchOffset+=(dataPage.items||[]).length;$('search-more').hidden=!dataPage.next;if(!items.length&&!append)empty($('search-results'),'No results. Try a different title or artist.');
 }catch(e){if(version===searchVersion)empty($('search-results'),e.message);}
}
function visibleCollection(){
 const query=$('collection-query').value.trim().toLocaleLowerCase(),sort=$('collection-sort').value;
 const items=collectionItems.filter(item=>!query||(item.title+' '+item.artist).toLocaleLowerCase().includes(query));
 return sort==='order'?items:items.slice().sort((a,b)=>(a[sort]||'').localeCompare(b[sort]||''));
}
function renderCollection(){if(collection?.type==='artist')cards($('collection-results'),visibleCollection());else rows($('collection-results'),visibleCollection(),{menu:true,manage:collection?.editable,numbered:collection?.type==='album'});}
function resetCollectionFilters(){$('collection-query').value='';$('collection-sort').value='order';document.querySelector('.collection-filter').hidden=true;}
function collectionHeader(){
 const artist=collection.type==='artist';document.querySelector('.collection-hero').classList.toggle('artist-hero',artist);$('collection-results').className=artist?'cards':'rows';$('collection-section-title').hidden=!artist;$('collection-find').hidden=artist;$('collection-order').hidden=artist;
 $('collection-title').textContent=collection.title;$('collection-type').textContent=collection.type==='playlist'?'SPOTIFY PLAYLIST':collection.type==='album'?'ALBUM':collection.type==='liked'?'YOUR SPOTIFY LIBRARY':'ARTIST';$('collection-subtitle').textContent=[collection.artist,collection.total?collection.total+' songs':''].filter(Boolean).join(' · ');
 $('collection-art').classList.toggle('liked-art',collection.type==='liked');if(collection.type==='liked')$('collection-art').replaceChildren(icon('heart'));else $('collection-art').replaceChildren(cover(collection.image,'art-fill'));$('collection-play').hidden=false;$('collection-edit').hidden=collection.type!=='playlist'||!collection.editable;$('collection-add').hidden=collection.type!=='playlist'||!collection.editable;$('collection-shuffle').hidden=false;
}
async function openLiked(){
 previousView=view==='collection'?previousView:view;page('collection');resetCollectionFilters();collection={type:'liked',title:'Liked Songs',artist:'Your Spotify library',uri:'glass:liked',editable:false};collectionItems=[];collectionOffset=0;collectionHeader();empty($('collection-results'),'Loading Liked Songs…');await loadCollection();
}
async function openCollection(item){
 previousView=view==='collection'?previousView:view;page('collection');resetCollectionFilters();collection={...item,editable:false};collectionOffset=0;collectionItems=[];collectionHeader();empty($('collection-results'),'Loading songs…');
 const version=++collectionVersion;
 try{const metadata=await api(item.type==='playlist'?'playlist':'album',{id:item.id});if(version!==collectionVersion)return;collection={...collection,...C.collectionItem(metadata,item.type),editable:metadata.owner?.id===profile?.id||!!metadata.collaborative||editableIds.has(item.id)};collection.snapshot=metadata.snapshot_id||'';collectionHeader();await loadCollection(false,version);}
 catch(e){if(version===collectionVersion)empty($('collection-results'),e.message);}
}
async function openArtist(item){
 resetCollectionFilters();previousView=view==='collection'?previousView:view;page('collection');collection={...item,type:'artist'};collectionOffset=0;collectionItems=[];collectionHeader();await loadCollection();
}
async function loadCollection(append=false,providedVersion){
 const version=providedVersion??++collectionVersion,info={...collection},epoch=accountGeneration;
 const valid=()=>version===collectionVersion&&view==='collection'&&epoch===accountGeneration;
 collectionOffset=0;collectionItems=[];let first=true;const status=$('collection-loading');status.hidden=true;
 try{
  await allPages(info.type==='playlist'?'playlistItems':info.type==='artist'?'artistAlbums':info.type==='liked'?'liked':'albumTracks',{id:info.id},{valid,onWait(ms){status.hidden=false;status.textContent='Spotify rate limit · Retrying in '+Math.ceil(ms/1000)+'s';},onPage(raw,start,data,count){
   let items;if(info.type==='liked'){items=raw.filter(x=>x.track).map(x=>{const track=C.trackItem(x.track);liked.set(track.uri,true);return track;});collection.total=data.total||count;$('home-liked-count').textContent=collection.total+' songs';collectionHeader();}else if(info.type==='playlist')items=C.playlistItems({items:raw},{...info,uri:info.uri},start);
   else if(info.type==='album')items=raw.map((t,i)=>C.trackItem(t,{...info,name:info.title,images:info.image?[{url:info.image}]:[],context:info.uri,position:start+i}));
   else items=raw.map(t=>C.collectionItem(t,'album'));
   collectionItems.push(...items);if($('collection-query').value||$('collection-sort').value!=='order')renderCollection();else if(info.type==='artist')cards($('collection-results'),items,!first);else rows($('collection-results'),items,{menu:true,manage:info.editable,numbered:info.type==='album'},!first);first=false;collectionOffset=count;
   loadingStatus(status,count,data.total,info.type==='artist'?'albums':'songs');
  }});
  if(!valid())return;status.hidden=true;if(!collectionItems.length)empty($('collection-results'),'Nothing available here. Some Spotify collections are restricted for development apps.');
 }catch(error){if(valid())retryStatus(status,error.message,()=>loadCollection());}
}
function openSheet(title,screen=false){$('sheet').classList.toggle('screen-sheet',screen);setIcon($('close-sheet'),screen?'back':'close');$('sheet-title').textContent=title;$('sheet-body').removeAttribute('data-sleep');$('sheet-body').replaceChildren();if(!$('sheet').open)$('sheet').showModal();return $('sheet-body');}
function closeSheet(){$('sheet').close();}
function actionButton(parent,title,image,handler,danger=false){const button=node('button','sheet-action'+(danger?' danger':''));button.append(icon(image),node('span','',title));button.onclick=handler;parent.append(button);return button;}
async function songMenu(item,manage=false){
 const parent=openSheet('Song options');const summary=node('div','song-summary'),text=node('span');text.append(node('strong','',item.title||'Spotify song'),node('small','',item.artist||''));summary.append(cover(item.image),text);parent.append(summary);
 actionButton(parent,liked.get(item.uri)?'Remove from Liked Songs':'Save to Spotify Liked Songs','heart',async()=>{closeSheet();await toggleLike(item);});
 actionButton(parent,'Add to playlist','playlist',()=>choosePlaylist(item));
 if(item.uri===player.uri)actionButton(parent,'Sleep timer','timer',()=>window.GlassSleep?.open());
 actionButton(parent,'Add to queue','queue',async()=>{closeSheet();try{await api('enqueue',{uri:item.uri});toast('Added to your Spotify queue.');}catch(e){toast(e.message);}});
 if(item.albumId)actionButton(parent,'Go to album','music',()=>{closeSheet();openCollection({type:'album',id:item.albumId,uri:item.albumUri,title:item.albumTitle,image:item.image,artist:item.artist});});
 if(manage&&collection?.type==='playlist'){
  if(item.position>0)actionButton(parent,'Move song up','up',()=>playlistMutation('moveItem',item,item.position-1));
  if(item.position+1<collection.total)actionButton(parent,'Move song down','down',()=>playlistMutation('moveItem',item,item.position+1));
  actionButton(parent,'Remove from this playlist','remove',()=>confirmRemove(item),true);
 }
}
function confirmRemove(item){const parent=openSheet('Remove this song?');parent.append(node('p','sheet-info','Remove “'+item.title+'” from “'+collection.title+'”? Spotify may remove every copy of this song from this playlist. It stays in other playlists.'));actionButton(parent,'Remove song','remove',()=>playlistMutation('removeItem',item),true);actionButton(parent,'Keep song','close',closeSheet);}
async function playlistMutation(action,item,to){
 const info={...collection};closeSheet();
 try{await api(action,action==='removeItem'?{id:info.id,uri:item.uri,position:item.position,snapshot:info.snapshot}:{id:info.id,from:item.position,to,snapshot:info.snapshot});toast(action==='removeItem'?'Song removed from Spotify playlist.':'Spotify playlist order updated.');await openCollection(info);refreshAt=0;}
 catch(e){toast(e.message);}
}
function collectionOptions(item){const parent=openSheet(item.title||'Collection');actionButton(parent,'Open '+(item.type==='album'?'album':'playlist'),'library',()=>{closeSheet();selectItem(item);});if(item.type==='playlist'&&(item.owner===profile?.id||editableIds.has(item.id)))actionButton(parent,'Rename playlist','edit',()=>playlistForm(item));}
async function choosePlaylist(item){
 const parent=openSheet('Add to playlist.',true),summary=node('div','song-summary'),text=node('span');text.append(node('strong','',item.title||'Spotify song'),node('small','',item.artist||''));summary.append(cover(item.image),text);parent.append(summary);
 const field=document.createElement('input');field.type='search';field.placeholder='Find a playlist';field.setAttribute('aria-label','Find a playlist');field.className='playlist-search';parent.append(field);actionButton(parent,'New playlist','plus',()=>playlistForm(null,item));const list=node('div','rows');parent.append(list);field.oninput=()=>list.querySelectorAll('.row').forEach(el=>el.hidden=!el.textContent.toLocaleLowerCase().includes(field.value.trim().toLocaleLowerCase()));empty(list,'Loading your playlists…');
 try{const data=await allPages('playlists',{}, {valid:()=>$('sheet').open&&parent.contains(list)});if(!$('sheet').open||!parent.contains(list))return;const items=data.filter(p=>p.owner?.id===profile?.id||p.collaborative||editableIds.has(p.id)).map(p=>C.collectionItem(p));rows(list,items,{menu:false,onClick:async p=>{closeSheet();try{await api('addItem',{id:p.id,uri:item.uri});toast('Added to “'+p.title+'” in Spotify.');refreshAt=0;}catch(e){toast(e.message);}}});field.oninput();if(!items.length)empty(list,'Create a playlist above. Only your editable playlists are listed.');}
 catch(e){if(parent.contains(list))empty(list,e.message);}
}

function playlistForm(existing=null,addSong=null){
 const parent=openSheet(existing?'Rename playlist':'New playlist',true),form=node('form','sheet-form');
 if(!existing){const artwork=node('div','new-playlist-art glass');artwork.append(icon('music'));parent.append(artwork);}const label=node('label','','Playlist name');const input=document.createElement('input');input.id='playlist-name';input.maxLength=100;input.required=true;input.placeholder='Evening drive';input.value=existing?.title||'';label.htmlFor=input.id;form.append(label,input);
 const check=document.createElement('input');check.type='checkbox';check.checked=true;const checkLabel=node('label','check-label');checkLabel.append(check,document.createTextNode('Private playlist'));if(!existing){const descriptionLabel=node('label','','Description');descriptionLabel.htmlFor='playlist-description';const description=document.createElement('textarea');description.id='playlist-description';description.maxLength=300;description.rows=3;description.placeholder='Songs for the way home';checkLabel.classList.add('sr-only');const privacy=node('div','privacy-toggle');privacy.setAttribute('role','group');privacy.setAttribute('aria-label','Playlist privacy');const privateButton=node('button','','Private'),publicButton=node('button','','Public');for(const button of [privateButton,publicButton]){button.type='button';privacy.append(button);}function setPrivate(value){check.checked=value;privateButton.setAttribute('aria-pressed',String(value));publicButton.setAttribute('aria-pressed',String(!value));}privateButton.onclick=()=>setPrivate(true);publicButton.onclick=()=>setPrivate(false);setPrivate(true);form.append(descriptionLabel,description,checkLabel,privacy);}
 const info=node('p','sheet-info',existing?'Changes will update your Spotify playlist.':'Created directly in your Spotify account.');const submit=node('button','primary',existing?'Save name':'Create playlist');submit.type='submit';form.append(info,submit);parent.append(form);
 form.onsubmit=async event=>{
  event.preventDefault();if(submit.disabled||!input.value.trim())return;submit.disabled=true;let created=null;
  try{
   if(existing){await api('renamePlaylist',{id:existing.id,name:input.value.trim()});closeSheet();toast('Playlist name updated in Spotify.');if(collection?.id===existing.id){collection.title=input.value.trim();collectionHeader();}}
   else{created=await api('createPlaylist',{name:input.value.trim(),description:$('playlist-description').value.trim(),public:!check.checked});editableIds.add(created.id);if(addSong)await api('addItem',{id:created.id,uri:addSong.uri});closeSheet();toast(addSong?'Playlist created and song added in Spotify.':'Playlist created in Spotify.');if(view==='library')loadLibrary();}
   refreshAt=0;refreshHome(true);
  }catch(e){if(created){closeSheet();toast('Playlist was created, but the song was not added: '+e.message);refreshAt=0;}else{info.textContent=e.message;submit.disabled=false;}}
 };
}
async function queue(){const parent=openSheet('Up next',true),list=node('div','rows');if(player.uri){const current=row({...player,type:'track'},{menu:false,onClick:()=>{closeSheet();showPlayer();}});current.classList.add('queue-current');const toggle=node('button','icon-button glass-button queue-toggle');toggle.setAttribute('aria-label',player.paused?'Play':'Pause');toggle.append(icon(player.paused?'play':'pause'));toggle.onclick=()=>command('toggle');current.append(toggle);parent.append(current);}parent.append(node('h3','','Next from your queue'),list);empty(list,'Loading queue…');try{const data=await api('queue');if(!$('sheet').open||!parent.contains(list))return;const items=(data.queue||[]).filter(x=>x.type==='track').map(C.trackItem);rows(list,items,{menu:false,onClick:item=>{closeSheet();playTrack(item);}});if(!items.length)empty(list,'Your queue is empty. Add a song from its options menu.');}catch(e){empty(list,e.message);}}
async function devices(){const parent=openSheet('Listen on.',true);empty(parent,'Looking for Spotify devices…');try{const data=await api('devices');if(!$('sheet').open||$('sheet-title').textContent!=='Listen on.')return;parent.replaceChildren();const items=data.devices||[],active=items.find(d=>d.is_active);if(active){const box=node('div','device-card glass'),text=node('span');text.append(node('strong','',/^(i2404|this phone)$/i.test(active.name)?'This phone':active.name),node('small','','Playing here'));box.append(icon(/^(i2404|this phone)$/i.test(active.name)?'phone':'speaker'),text);parent.append(box);}parent.append(node('h3','','Available through Spotify'));for(const device of items.filter(d=>!d.is_active))actionButton(parent,device.name,'speaker',async()=>{try{await api('transfer',{device:device.id,play:!player.paused});player.device=device.name;updatePlayer();closeSheet();toast('Playback moved to '+device.name+'.');}catch(e){toast(e.message);}});parent.append(node('p','sheet-info','Open Spotify on a device to make it available.'));if(!items.length)empty(parent,'Open Spotify on a device, then check again.');}catch(e){if($('sheet-title').textContent==='Listen on.')empty(parent,e.message);}}

async function recentList(){const parent=openSheet('Recently played'),list=node('div','rows');parent.append(list);rows(list,recentCache,{menu:false,onClick:item=>{closeSheet();playTrack(item);}});if(!recentCache.length)empty(list,'Your Spotify listening history will appear here when available.');}
window.glassEvent=(type,data)=>{
 if(type==='response'){const p=requests.get(data.id);if(!p)return;clearTimeout(p.timer);requests.delete(data.id);if(data.error){const error=new Error(data.error);if(Number.isFinite(data.retryAfterMs)&&data.retryAfterMs>0)error.retryAfterMs=data.retryAfterMs;p.reject(error);}else p.resolve(data.data);return;}
 if(type==='error'||type==='notice')toast(data.message);
 if(type==='playerError'){$('connection-diagnostics').hidden=false;$('player-error-code').textContent=data.code;$('player-error-help').textContent=data.message;}
 if(type==='settings'){
  if(clientKey&&clientKey!==(data.clientId||'')){accountGeneration++;libraryVersion++;collectionVersion++;searchVersion++;playlistsCache=[];recentCache=[];profile=null;liked.clear();refreshAt=0;}clientKey=data.clientId||'';
  $('client-id').value=data.clientId||'';authorized=data.authorized==='true';syncEnabled=data.syncEnabled==='true';$('installed-sha').value=data.fingerprint||'Available inside the Android app';$('installed-package').textContent=data.packageName||'in.joel.glass';
  $('auth-status').textContent=authorized?'Spotify library: signed in':'Spotify library: not connected';$('scope-status').textContent=authorized&&!syncEnabled?'Enable Spotify sync once to grant likes, playlists and queue permissions.':syncEnabled?'Likes and playlist changes save to your Spotify account.':'';renderHome();
 }
 if(type==='connection'){connected=data.status==='connected';$('connection-status').textContent=connected?'Connected to Spotify':data.status==='connecting'?'Connecting…':'Player disconnected';if(connected){$('connection-diagnostics').hidden=true;$('player-status').textContent='Spotify connected · Audio handled by Spotify';}else $('player-status').textContent='Connect player in Settings';}
 if(type==='player'||type==='media'){
  if(!data.title)return;
  const old=player.uri;player={...player,...data,image:data.uri===old?player.image:''};tick=Date.now();updatePlayer();
 }
 if(type==='artwork'&&data.uri===player.uri){player.image=data.image;renderArtwork(data.image);}
 if(type==='authorized'){authorized=true;syncEnabled=true;toast('Spotify sync enabled. Your music is ready.');refreshAt=0;page('home');refreshCurrent();}
 if(type==='resume'){if(authorized){refreshHome(true);refreshCurrent();if(view==='library')loadLibrary();}}
 if(type==='navigate'){if(data.screen==='player')showPlayer();else if(['home','library','widgets','settings','search','profile','connection'].includes(data.screen))page(data.screen);}
 if(type==='logout'){
  accountGeneration++;libraryVersion++;collectionVersion++;searchVersion++;authorized=false;syncEnabled=false;profile=null;playlistsCache=[];recentCache=[];liked.clear();searchHistory=[];saveSearches();renderSearches();refreshAt=0;player={paused:true,position:0,duration:0};lastUri='';renderArtwork('');updatePlayer();
  for(const p of requests.values()){clearTimeout(p.timer);p.reject(new Error('Spotify account disconnected.'));}requests.clear();page('connection');toast('Spotify account disconnected. Device bookmarks stay on this phone.');
 }
};
window.glassBack=()=>{if($('standby').open){window.closeStandby?.();return true;}if($('sheet').open){closeSheet();return true;}if($('player').open){$('player').close();return true;}if(view!=='home'){page('home');return true;}return false;};
function command(action,value=''){
 if(preview){if(action==='toggle')player.paused=!player.paused;if(action==='shuffle')player.shuffle=value==='true';if(action==='repeat')player.repeat=Number(value);if(action==='next'||action==='previous'){const items=GlassDemo.tracks;const i=items.findIndex(t=>t.uri===player.uri),next=items[(Math.max(0,i)+(action==='next'?1:items.length-1))%items.length];player={...player,...C.trackItem(next),position:0};}updatePlayer();return;}
 bridge('command',action,value);
}
hydrateIcons();greeting();updateHeader(view);
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>page(b.dataset.page));$('settings-button').onclick=()=>page('profile');$('open-settings').onclick=()=>page('settings');$('profile-settings').onclick=()=>page('settings');$('settings-widgets').onclick=()=>page('widgets');$('profile-refresh').onclick=()=>refreshHome(true);$('open-widgets').onclick=()=>page('widgets');$('home-connect').onclick=()=>authorized?bridge('authorize'):page('connection');$('home-refresh').onclick=()=>refreshHome(true);$('view-recent').onclick=recentList;
document.querySelectorAll('#home-filters button').forEach(b=>b.onclick=()=>{if(b.dataset.filter==='liked'){openLiked();return;}homeFilter=b.dataset.filter;document.querySelectorAll('#home-filters button').forEach(x=>x.classList.toggle('active',x===b));renderHome();});
document.querySelectorAll('#library-filters button').forEach(b=>b.onclick=()=>setLibraryKind(b.dataset.kind));$('create-playlist').onclick=()=>playlistForm();
$('search-form').onsubmit=e=>{e.preventDefault();search();};$('search-more').onclick=()=>search(true);document.querySelectorAll('#search-filters button').forEach(b=>b.onclick=()=>{searchType=b.dataset.type;document.querySelectorAll('#search-filters button').forEach(x=>x.classList.toggle('active',x===b));if($('query').value.trim())search();});
$('collection-back').onclick=()=>page(previousView==='collection'?'library':previousView);$('header-back').onclick=()=>view==='collection'?page(previousView==='collection'?'library':previousView):page(view==='connection'?'settings':'home');$('profile-bookmarks').onclick=()=>{page('library');setLibraryKind('bookmarks');};$('library-search').onclick=()=>{$('library-query').hidden=!$('library-query').hidden;if(!$('library-query').hidden)$('library-query').focus();};$('library-query').oninput=filterLibrary;$('collection-play').onclick=async()=>{if(collection?.type==='artist'){if(preview)playTrack(C.trackItem(GlassDemo.tracks[0]));else if(bridge('command','play',collection.uri))showPlayer();return;}const item=visibleCollection()[0];if(item)playTrack(item);};$('collection-query').oninput=renderCollection;$('collection-sort').onchange=renderCollection;$('collection-edit').onclick=()=>playlistForm(collection);
$('collection-find').onclick=()=>{document.querySelector('.collection-filter').hidden=false;$('collection-query').focus();};$('collection-order').onclick=()=>{document.querySelector('.collection-filter').hidden=false;$('collection-sort').focus();};
$('collection-add').onclick=()=>{page('search');toast('Find a song, then choose Add to playlist from its options.');};
$('collection-shuffle').onclick=async()=>{if(collection?.type==='artist'){$('collection-play').click();command('shuffle','true');return;}const first=visibleCollection()[0];if(first){await playTrack(first);command('shuffle','true');}};
$('collection-menu').onclick=()=>{const parent=openSheet(collection?.title||'Collection');if(collection?.editable)actionButton(parent,'Rename playlist','edit',()=>playlistForm(collection));actionButton(parent,'Search this collection','search',()=>{closeSheet();$('collection-find').click();});actionButton(parent,'Sort songs','sort',()=>{closeSheet();$('collection-order').click();});};
$('save-client').onclick=()=>bridge('configure',$('client-id').value.trim());$('connect-button').onclick=()=>bridge('connect');$('authorize-button').onclick=()=>bridge('authorize');$('copy-sha').onclick=()=>bridge('copyFingerprint');$('logout').onclick=()=>bridge('logout');
$('pin-basic').onclick=()=>bridge('pinWidget','basic');$('pin-compact').onclick=()=>bridge('pinWidget','compact');$('pin-expanded').onclick=()=>bridge('pinWidget','expanded');$('system-media-settings').onclick=()=>bridge('systemMediaSettings');
$('mini-player').onclick=showPlayer;$('close-player').onclick=()=>$('player').close();$('mini-toggle').onclick=() =>command('toggle');$('mini-next').onclick=()=>command('next');$('toggle').onclick=()=>command('toggle');$('previous').onclick=()=>command('previous');$('next').onclick=()=>command('next');$('shuffle').onclick=()=>command('shuffle',String(!player.shuffle));$('repeat').onclick=()=>command('repeat',String((player.repeat+1)%3));$('progress').oninput=()=>{$('progress').style.setProperty('--fill',100*Number($('progress').value)/Math.max(1,Number($('progress').max))+'%');};$('progress').onchange=()=>{command('seek',$('progress').value);};$('save-song').onclick=()=>toggleLike(player);$('player-menu').onclick=()=>player.uri?songMenu(player):toast('Play a song first.');$('add-playing').onclick=()=>player.uri?choosePlaylist(player):toast('Play a song first.');$('open-queue').onclick=queue;$('output-device').onclick=devices;$('close-sheet').onclick=closeSheet;
$('link-form').onsubmit=e=>{e.preventDefault();const uri=C.uriFromLink($('spotify-link').value);if(!uri){toast('Paste an open.spotify.com song, album or playlist link.');return;}if(uri.startsWith('spotify:track:'))playTrack({uri,title:'Spotify song'});else if(uri.startsWith('spotify:playlist:')||uri.startsWith('spotify:album:'))openCollection({uri,id:uri.split(':').pop(),type:uri.split(':')[1],title:'Spotify collection'});else openArtist({uri,id:uri.split(':').pop(),type:'artist',title:'Spotify artist'});};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&authorized){refreshHome(true);refreshCurrent();}});
setInterval(()=>{const now=Date.now();if((connected||preview)&&!player.paused&&player.duration){player.position=Math.min(player.duration,(player.position||0)+now-tick);if(document.activeElement!==$('progress'))$('progress').value=player.position;$('elapsed').textContent=C.formatTime(player.position);$('mini-progress').style.width=(100*player.position/player.duration)+'%';$('progress').style.setProperty('--fill',(100*player.position/player.duration)+'%');}tick=now;},500);
$('clear-searches').onclick=()=>{searchHistory=[];saveSearches();renderSearches();};document.querySelectorAll('#genre-grid button').forEach(b=>b.onclick=()=>{$('query').value=b.dataset.query;searchType='track';document.querySelectorAll('#search-filters button').forEach(x=>x.classList.toggle('active',x.dataset.type==='track'));search();});$('query').addEventListener('input',()=>{if(!$('query').value.trim()){$('search-discovery').hidden=false;searchVersion++;$('search-results').replaceChildren();$('search-more').hidden=true;}});renderSearches();renderHome();updatePlayer();
if(preview){$('preview-banner').hidden=false;authorized=true;syncEnabled=true;connected=true;$('connection-status').textContent='Design preview';$('auth-status').textContent='Spotify library · Design preview';player={...player,...C.trackItem(GlassDemo.tracks[0]),position:102000};updatePlayer();refreshHome(true);}
else if(native)window.GlassNative.ready();

$('settings-profile').onclick=()=>page('profile');$('open-connection').onclick=()=>page('connection');$('home-liked').onclick=openLiked;$('feature-art').onclick=$('feature-open').onclick=()=>player.uri?showPlayer():recentCache[0]?playTrack(recentCache[0]):page('connection');$('feature-toggle').onclick=()=>player.uri?command('toggle'):recentCache[0]?playTrack(recentCache[0]):page('connection');
