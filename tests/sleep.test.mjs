import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const S=createRequire(import.meta.url)('../app/src/main/assets/sleep-core.js');
test('sleep timer accepts only bounded whole-minute input',()=>{for(const value of [1,'15',720])assert.equal(S.minutes(value),Number(value));for(const value of [0,721,-1,1.5,'1.5','',null,true,{},Infinity])assert.throws(()=>S.minutes(value));});
test('countdown handles rounding and expired timers',()=>{assert.equal(S.format(1),'0:01');assert.equal(S.format(900000),'15:00');assert.equal(S.format(-1),'0:00');assert.equal(S.format(NaN),'0:00');});
test('native sleep state never invents active or permission status',()=>{assert.equal(S.state({active:'true',canExact:'true',mode:'unknown'}).active,false);assert.equal(S.state({remainingMs:-1}).remainingMs,0);assert.equal(S.state({active:true,mode:'track'}).mode,'track');});
