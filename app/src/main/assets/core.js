(function(root){
 const uriFromLink=value=>{
  const s=String(value||'').trim();if(/^spotify:(track|album|playlist|artist):[A-Za-z0-9]{22}$/.test(s))return s;
  try{const u=new URL(s),m=u.pathname.match(/^\/(?:intl-[a-z]+\/)?(track|album|playlist|artist)\/([A-Za-z0-9]{22})\/?$/);return u.protocol==='https:'&&u.hostname==='open.spotify.com'&&m?`spotify:${m[1]}:${m[2]}`:null;}catch{return null;}
 };
 const formatTime=ms=>{const s=Math.floor(Math.max(0,Number(ms)||0)/1000);return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;};
 const imageOf=item=>item?.images?.[0]?.url||item?.album?.images?.[0]?.url||'';
 const trackItem=(t,parent={})=>({type:'track',id:t.id||t.uri?.split(':').pop(),uri:t.uri,title:t.name,artist:(t.artists||[]).map(a=>a.name).join(', '),image:imageOf(t)||imageOf(parent),duration:t.duration_ms||0,albumId:t.album?.id||parent.id,albumTitle:t.album?.name||parent.name,albumUri:t.album?.uri||parent.uri,context:parent.context||'',position:parent.position??0});
 const playlistItems=(data,parent={},offset=0)=>(data.items||[]).map((x,i)=>{const t=x?.item||x?.track;return t&&t.type==='track'&&t.uri?trackItem(t,{...parent,context:parent.uri,position:offset+i}):null;}).filter(Boolean);
 const collectionItem=(item,type=item.type||'playlist')=>({type,id:item.id,uri:item.uri,title:item.name,artist:type==='album'?(item.artists||[]).map(a=>a.name).join(', '):type==='artist'?'Artist':item.owner?.display_name||'Spotify playlist',image:imageOf(item),snapshot:item.snapshot_id||'',owner:item.owner?.id||'',collaborative:!!item.collaborative,total:item.items?.total??item.tracks?.total??item.total_tracks??0});
 const dedupe=items=>{const seen=new Set();return items.filter(x=>x?.uri&&!seen.has(x.uri)&&seen.add(x.uri));};
 const safeImage=value=>{try{const s=String(value||'');return s.startsWith('data:image/')?s:new URL(s).protocol==='https:'?s:'';}catch{return '';}};
 const api={uriFromLink,formatTime,trackItem,playlistItems,collectionItem,dedupe,safeImage,imageOf};if(typeof module!=='undefined')module.exports=api;root.GlassCore=api;
})(typeof window!=='undefined'?window:globalThis);
