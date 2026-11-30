(function(root){
 const defaults={hue:190,reduceEffects:false,rotation:'auto',standbyEnabled:false,nightDimming:true,clock24:true,screensaverMusic:false};
 function preferences(value={}){
  const result={...defaults};
  if(Number.isInteger(value.hue)&&value.hue>=0&&value.hue<=359)result.hue=value.hue;
  for(const key of ['reduceEffects','standbyEnabled','nightDimming','clock24','screensaverMusic'])if(typeof value[key]==='boolean')result[key]=value[key];
  if(value.rotation==='portrait'||value.rotation==='auto')result.rotation=value.rotation;
  return result;
 }
 function shouldStandby(p,e,dismissed=false){return !!(p.standbyEnabled&&e.foreground&&e.charging&&e.landscape&&!dismissed);}
 const api={defaults,preferences,shouldStandby};
 if(typeof module!=='undefined')module.exports=api;
 root.GlassDisplay=api;
})(typeof window!=='undefined'?window:globalThis);
