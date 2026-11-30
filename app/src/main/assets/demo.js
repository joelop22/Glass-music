/* Explicit browser-only design fixture. Never enabled inside the Android app. */
'use strict';
window.GlassDemo=(()=>{
 const id=n=>String(n).padStart(22,'0');
 const art=(a,b)=>'data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="500" height="500" fill="url(#g)"/><circle cx="335" cy="175" r="58" fill="#f6e0ab" opacity=".85"/><path d="M0 350Q120 270 260 350T500 320V500H0" fill="#122b39" opacity=".4"/><path d="M0 400Q140 315 300 405T500 370V500H0" fill="#08232e" opacity=".65"/></svg>`);
 const colours=[['#537a85','#b0d6c5'],['#424b75','#b7abc9'],['#406b59','#9ec1ac'],['#82704e','#d1a86d'],['#355567','#609398'],['#415263','#a2b2c0']];
 const titles=['Blue Hour','Monsoon Letters','Quiet Roads','Afterglow','Tide and Time','Nightfall'];
 const artists=['Aster Lane','Vellam Street','Cedar North','Pine Grove','Northfield','Kestrel Way'];
 const tracks=titles.map((name,n)=>({type:'track',id:id(n+1),uri:'spotify:track:'+id(n+1),name,artists:[{name:artists[n]}],duration_ms:248000-n*5000,album:{id:id(n+30),uri:'spotify:album:'+id(n+30),name:name+' EP',images:[{url:art(...colours[n])}]}}));
 let saved=new Set([tracks[0].uri,tracks[2].uri]);
 const lists=['Malayalam favourites','Guitar hours','Late nights','On repeat','Evening drive'].map((name,n)=>({id:id(n+10),uri:'spotify:playlist:'+id(n+10),type:'playlist',name,owner:{id:'demo-joel',display_name:'Joel'},images:[{url:art(...colours[n])}],snapshot_id:'demo1',items:{total:tracks.length}}));
 const page=(items,offset=0,limit=20)=>({items:items.slice(offset,offset+limit),total:items.length,next:offset+limit<items.length?'more':null});
 return {tracks,art,async request(action,p={}){
  await new Promise(r=>setTimeout(r,120));
  if(action==='profile')return {id:'demo-joel',display_name:'Joel'};
  if(action==='albums')return page(tracks.map(t=>({album:{...t.album,type:'album',artists:t.artists,total_tracks:6}})),p.offset);
  if(action==='playlists')return page(lists,p.offset);
  if(action==='playlist')return lists.find(l=>l.id===p.id)||lists[0];
  if(action==='playlistItems')return {...page(tracks.map(item=>({item})),p.offset),snapshot_id:'demo1'};
  if(action==='liked')return page(tracks.filter(t=>saved.has(t.uri)).map(track=>({track})),p.offset);
  if(action==='recent')return {items:tracks.map(track=>({track,context:{uri:lists[0].uri}}))};
  if(action==='contains')return [saved.has(p.uri)];
  if(action==='like'){saved.add(p.uri);return {};}
  if(action==='unlike'){saved.delete(p.uri);return {};}
  if(action==='search'){
   if(p.type==='album')return {albums:page(tracks.map(t=>({...t.album,name:t.name,type:'album',artists:t.artists})),p.offset,10)};
   if(p.type==='artist')return {artists:page(tracks.map(t=>({id:t.id,uri:'spotify:artist:'+t.id,type:'artist',name:t.artists[0].name,images:t.album.images})),p.offset,10)};
   return {tracks:page(tracks,p.offset,10)};
  }
  if(action==='album')return {...tracks[0].album,type:'album',artists:tracks[0].artists,total_tracks:tracks.length};
  if(action==='albumTracks')return page(tracks,p.offset);
  if(action==='artistAlbums')return page(tracks.map(t=>({...t.album,type:'album',artists:t.artists})),p.offset);
  if(action==='createPlaylist'){const item={...lists[0],id:id(100+lists.length),uri:'spotify:playlist:'+id(100+lists.length),name:p.name,public:p.public};lists.unshift(item);return item;}
  if(action==='renamePlaylist'){const l=lists.find(x=>x.id===p.id);if(l)l.name=p.name;return {};}
  if(action==='queue')return {currently_playing:tracks[0],queue:tracks.slice(1)};
  if(action==='devices')return {devices:[{id:'demo-phone',name:'This phone',type:'Smartphone',is_active:true}]};
  if(action==='current')return {item:tracks[0],is_playing:false,progress_ms:102000,device:{name:'This phone'},context:{uri:lists[0].uri}};
  return {snapshot_id:'demo2'};
 }};
})();
