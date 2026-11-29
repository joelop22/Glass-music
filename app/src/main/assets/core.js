(function(root){
  const uriFromLink = value => {
    const s=value.trim();
    if(/^spotify:(track|album|playlist|artist):[A-Za-z0-9]{22}$/.test(s))return s;
    try {const u=new URL(s);const m=u.pathname.match(/^\/(?:intl-[a-z]+\/)?(track|album|playlist|artist)\/([A-Za-z0-9]{22})\/?$/);return u.protocol==='https:'&&u.hostname==='open.spotify.com'&&m?`spotify:${m[1]}:${m[2]}`:null;}catch{return null;}
  };
  const formatTime = ms => {const s=Math.floor(Math.max(0,Number(ms)||0)/1000);return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;};
  const trackItem=t=>({uri:t.uri,title:t.name,artist:(t.artists||[]).map(a=>a.name).join(', '),image:t.album?.images?.[0]?.url||'',duration:t.duration_ms||0});
  const playlistItems=data=>(data.items||[]).map(x=>x?.item||x?.track).filter(x=>x&&x.type==='track'&&x.uri).map(trackItem);
  const api={uriFromLink,formatTime,trackItem,playlistItems};
  if(typeof module!=='undefined')module.exports=api;
  root.GlassCore=api;
})(typeof window!=='undefined'?window:globalThis);
