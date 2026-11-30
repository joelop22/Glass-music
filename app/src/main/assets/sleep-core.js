(function(root){
 function minutes(value){if(typeof value!=='number'&&(typeof value!=='string'||!/^\d+$/.test(value.trim())))throw new Error('Choose 1–720 whole minutes.');const n=Number(value);if(!Number.isInteger(n)||n<1||n>720)throw new Error('Choose 1–720 whole minutes.');return n;}
 function format(ms){const seconds=Math.max(0,Math.ceil((Number(ms)||0)/1000));return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');}
 function state(value={}){return {active:value.active===true,mode:value.mode==='track'?'track':'duration',canExact:value.canExact===true,remainingMs:Math.max(0,Number(value.remainingMs)||0),message:typeof value.message==='string'?value.message:'',error:value.error===true,paused:value.paused===true};}
 const api={minutes,format,state};if(typeof module!=='undefined')module.exports=api;root.GlassSleepCore=api;
})(typeof window!=='undefined'?window:globalThis);
