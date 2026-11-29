import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {uriFromLink,formatTime,playlistItems}=require('../app/src/main/assets/core.js');
test('accepts official links and strips query parameters',()=>{
 assert.equal(uriFromLink('https://open.spotify.com/track/1234567890123456789012?si=abc'),'spotify:track:1234567890123456789012');
 assert.equal(uriFromLink('https://open.spotify.com/intl-en/album/1234567890123456789012'),'spotify:album:1234567890123456789012');
});
test('rejects lookalike domains, non-HTTPS links and malformed URIs',()=>{
 for(const value of ['https://open.spotify.com.evil.test/track/1234567890123456789012','http://open.spotify.com/track/1234567890123456789012','javascript:alert(1)','spotify:track:abc','https://evil.test'])assert.equal(uriFromLink(value),null);
});
test('handles unavailable and renamed playlist items',()=>{
 const track={type:'track',uri:'spotify:track:1234567890123456789012',name:'Song',artists:[{name:'Artist'}]};
 assert.equal(playlistItems({items:[null,{item:null},{item:{type:'episode'}},{item:track},{track}]}).length,2);
 assert.equal(playlistItems({items:[{item:track}]})[0].artist,'Artist');
});
test('formats duration safely',()=>{
 assert.equal(formatTime(185000),'3:05');assert.equal(formatTime(-1),'0:00');assert.equal(formatTime(undefined),'0:00');
});
test('unavailable playlist entries retain absolute song positions',()=>{
 const t={type:'track',uri:'spotify:track:1234567890123456789012',name:'Song',artists:[]};
 const items=playlistItems({items:[{item:null},{item:t}]},{uri:'spotify:playlist:1234567890123456789012'},20);
 assert.equal(items[0].position,21);assert.equal(items[0].context,'spotify:playlist:1234567890123456789012');
});
