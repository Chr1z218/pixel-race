const DISTANCES = [201.168, 402.336, 804.672];
export const TTL = 30 * 60 * 1000;
const DISCONNECT = 30000, RACE_LIMIT = 180000, COUNTDOWN = 4000;
const validToken = t => typeof t === 'string' && /^[a-f0-9]{64}$/.test(t);
const finite = (x,lo,hi) => typeof x === 'number' && Number.isFinite(x) && x>=lo && x<=hi;
export class RoomError extends Error { constructor(message,status=400){super(message);this.status=status;} }
function nameOf(s){return String(s??'Driver').normalize('NFKC').replace(/[^\p{L}\p{N} ._-]/gu,'').trim().slice(0,20)||'Driver';}
function cleanCar(car){
 if(!car||typeof car!=='object'||Array.isArray(car)||JSON.stringify(car).length>24000||typeof car.id!=='string'||! /^[a-z0-9_]{1,40}$/.test(car.id)||!/^#[a-f0-9]{6}$/i.test(car.color)||!car.parts||typeof car.parts!=='object'||!Array.isArray(car.gears)||car.gears.length<3||car.gears.length>12||!car.gears.every(x=>finite(x,.45,5.5)))throw new RoomError('Invalid car build');
 // Reject prototype keys at every level; the original game performs its comprehensive save validation on receipt.
 const json=JSON.stringify(car);if(/"(?:__proto__|constructor|prototype)"\s*:/.test(json))throw new RoomError('Invalid car build');
 return JSON.parse(json);
}
export function newPlayer(input,token,now){return {token,name:nameOf(input.name),car:cleanCar(input.car),ready:false,haveCar:false,rematch:false,frame:null,seen:now};}
export function createState(input,code,token,now){if(!DISTANCES.includes(input.len))throw new RoomError('Invalid race distance');return {code,len:input.len,heat:1,start:null,done:false,closed:false,players:[newPlayer(input,token,now)]};}
function frameOf(frame,len,now,start){
 if(!frame||typeof frame!=='object'||!finite(frame.x,-20,len+10)||!finite(frame.v,0,250)||!finite(frame.gear,0,12)||!finite(frame.rpm,0,30000))return null;
 const elapsed=Math.max(0,(now-start)/1000), rt=finite(frame.rt,0,180)?frame.rt:null;
 const finish=finite(frame.finish,1,Math.min(180,elapsed+1.5))&&frame.x>=len-.2?frame.finish:null;
 return {x:Math.min(len,frame.x),v:frame.v,gear:Math.trunc(frame.gear),rpm:frame.rpm,rt,finish};
}
export function snapshot(room,token,now,includeOtherCar=true){return {code:room.code,token,len:room.len,heat:room.heat,start:room.start,done:room.done,now,players:room.players.map(p=>({self:p.token===token,name:p.name,ready:p.ready,frame:p.frame,...(p.token!==token&&includeOtherCar?{car:p.car}:{})}))};}
export function updateState(room,input,token,now){
 if(room.closed)throw new RoomError('Room closed or opponent left',410);
 if(input.op==='join'){
   if(room.players.length!==1||room.start)throw new RoomError('Room is full',409);
   if(now-room.players[0].seen>DISCONNECT)throw new RoomError('Room expired',410);
   room.players.push(newPlayer(input,token,now));return snapshot(room,token,now,true);
 }
 if(!validToken(input.token))throw new RoomError('Invalid room token',403);
 const self=room.players.find(p=>p.token===input.token);if(!self)throw new RoomError('Invalid room token',403);
 if(input.op==='leave'){room.closed=true;return {ok:true};}
 if(input.op!=='status')throw new RoomError('Unknown room operation');
 if(room.players.some(p=>p!==self&&now-p.seen>DISCONNECT)){room.closed=true;throw new RoomError('Opponent disconnected',410);}
 self.seen=now;
 // Ignore a delayed packet from a previous rematch round.
 if(input.heat!==room.heat)return snapshot(room,self.token,now,!input.haveCar);
 self.haveCar=self.haveCar||input.haveCar===true;
 if(!room.start){self.ready=self.ready||input.ready===true;if(room.players.length===2&&room.players.every(p=>p.ready&&p.haveCar))room.start=now+COUNTDOWN;}
 if(room.start&&!room.done){
   if(input.frame&&now>=room.start-COUNTDOWN){const frame=frameOf(input.frame,room.len,now,room.start);if(frame&&self.frame?.finish==null)self.frame=frame;}
   if(room.players.length===2&&(room.players.every(p=>p.frame?.finish!=null)||now>=room.start+RACE_LIMIT))room.done=true;
 }
 if(room.done){self.rematch=self.rematch||input.rematch===true;if(room.players.every(p=>p.rematch)){
    room.heat++;room.start=null;room.done=false;
    for(const p of room.players){p.ready=false;p.rematch=false;p.frame=null;}
 }}
 return snapshot(room,self.token,now,!input.haveCar);
}
