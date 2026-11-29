import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),D=require('../app/src/main/assets/display-core.js');
test('display preferences reject invalid values without creating a light theme',()=>{
 const p=D.preferences({hue:400,rotation:'landscape',reduceEffects:'true',standbyEnabled:true,theme:'light'});
 assert.equal(p.hue,205);assert.equal(p.rotation,'auto');assert.equal(p.reduceEffects,false);assert.equal(p.standbyEnabled,true);assert.equal(p.theme,undefined);
 assert.equal(D.preferences({hue:0}).hue,0);assert.equal(D.preferences({hue:359}).hue,359);
});
test('automatic StandBy requires charging, landscape, a foreground app and consent',()=>{
 const enabled=D.preferences({standbyEnabled:true}),env={foreground:true,charging:true,landscape:true};
 assert.equal(D.shouldStandby(enabled,env),true);
 for(const key of ['foreground','charging','landscape'])assert.equal(D.shouldStandby(enabled,{...env,[key]:false}),false);
 assert.equal(D.shouldStandby(D.defaults,env),false);assert.equal(D.shouldStandby(enabled,env,true),false);
});
