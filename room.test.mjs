import test from 'node:test';import assert from 'node:assert/strict';
import {createState,updateState,snapshot} from './netlify/lib/room-core.mjs';
const t1='a'.repeat(64), t2='b'.repeat(64), t3='c'.repeat(64), start=100000;
const car={id:'fox',color:'#ffffff',parts:{},gears:[3.5,2,1,.9,.7],owned:{}};
const make=()=>createState({len:402.336,name:'One',car},'ABCD2345',t1,start);
const status=(room,token,props={},now=start+300)=>updateState(room,{op:'status',token,heat:room.heat,haveCar:true,...props},t3,now);
test('private room lifecycle, two ready players, synchronized race, result and rematch',()=>{
 let r=make();let host=snapshot(r,t1,start);assert.equal(host.players.length,1);assert.equal(host.token,t1);
 let msg=updateState(r,{op:'join',name:'Two',car},t2,start+100);assert.equal(msg.players.length,2);assert.equal(msg.players[0].self,false);assert.deepEqual(msg.players[0].car,car);assert.equal(msg.players[0].token,undefined);
 assert.throws(()=>updateState(r,{op:'join',name:'Three',car},t3,start+200),/full/);
 assert.equal(status(r,t1,{ready:true}).start,null);const a=status(r,t2,{ready:true},start+400);assert.equal(a.start,start+4400);assert.equal(status(r,t1,{},start+450).start,a.start);
 const f={x:r.len,v:60,gear:4,rpm:5000,rt:.2,finish:9.5};
 assert.equal(status(r,t1,{frame:f},a.start+10000).done,false);let done=status(r,t2,{frame:{...f,finish:10}},a.start+11000);assert.equal(done.done,true);assert.equal(done.players[0].frame.finish,9.5);assert.equal(done.players[1].frame.finish,10);
 assert.equal(status(r,t1,{rematch:true},a.start+11100).heat,1);assert.equal(status(r,t2,{rematch:true},a.start+11200).heat,2);assert.equal(r.start,null);assert.equal(r.players[0].frame,null);assert.equal(r.players[1].ready,false);
 assert.equal(updateState(r,{op:'leave',token:t1},t3,a.start+12000).ok,true);assert.throws(()=>status(r,t2),/closed/);
});
test('rejects invalid clients and detects abandoned rooms',()=>{let r=make();assert.throws(()=>status(r,t3),/Invalid room token/);assert.throws(()=>updateState(r,{op:'join',car},t2,start+31000),/expired/);assert.throws(()=>createState({len:1,car},'ABCD2345',t1,start),/distance/);});
test('does not accept finish before race elapsed time or unrealistic frames',()=>{let r=make();updateState(r,{op:'join',name:'Two',car},t2,start+100);status(r,t1,{ready:true});let a=status(r,t2,{ready:true},start+400);let msg=status(r,t1,{frame:{x:r.len,v:80,gear:4,rpm:6000,rt:0,finish:10}},a.start+100);assert.equal(msg.players[0].frame.finish,null);msg=status(r,t1,{frame:{x:999999,v:10000,gear:4,rpm:6000,rt:0,finish:1}},a.start+500);assert.equal(msg.players[0].frame.finish,null);});
