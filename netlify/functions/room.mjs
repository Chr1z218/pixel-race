import { randomBytes } from 'node:crypto';
import { getDatabase } from '@netlify/database';
import { createState, updateState, snapshot, RoomError, TTL } from '../lib/room-core.mjs';
export const config = { path: '/room' };
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'};
const reply=(x,status=200)=>new Response(JSON.stringify(x),{status,headers});
const token=()=>randomBytes(32).toString('hex');
function code(){return Array.from(randomBytes(8),v=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[v%32]).join('');}
export default async function handler(request){
 if(request.method==='GET')return reply({service:'Pixel Race Friendlies',protocol:1,status:'online'});
 if(request.method!=='POST')return reply({error:'Method not allowed'},405);
 let body;try{const text=await request.text();if(text.length>48000)return reply({error:'Request too large'},413);body=JSON.parse(text);}catch{return reply({error:'Invalid JSON'},400);}
 if(!body||typeof body!=='object'||Array.isArray(body))return reply({error:'Invalid request'},400);
 const now=Date.now();let client;
 try{
  const db=getDatabase();client=await db.pool.connect();
  if(body.op==='create'){
   // Opportunistic expiration; only short-lived, private race rooms are stored.
   await client.query('DELETE FROM race_rooms WHERE expires_at < NOW()');
   for(let tries=0;tries<6;tries++){
    const c=code(),t=token(),state=createState(body,c,t,now);
    const result=await client.query('INSERT INTO race_rooms(code,state,expires_at) VALUES($1,$2::jsonb,$3) ON CONFLICT DO NOTHING',[c,JSON.stringify(state),new Date(now+TTL)]);
    if(result.rowCount===1)return reply(snapshot(state,t,now,true));
   }
   return reply({error:'Could not create room. Try again.'},503);
  }
  const c=String(body.code??'').trim().toUpperCase();if(!/^[A-Z2-9]{8}$/.test(c))return reply({error:'Invalid room code'},400);
  await client.query('BEGIN');
  const result=await client.query('SELECT state FROM race_rooms WHERE code=$1 AND expires_at > NOW() FOR UPDATE',[c]);
  if(!result.rows.length){await client.query('ROLLBACK');return reply({error:'Room not found or expired'},410);}
  const state=result.rows[0].state;let response;
  try{response=updateState(state,body,token(),now);}catch(err){
   if(err instanceof RoomError){if(state.closed)await client.query('UPDATE race_rooms SET state=$2::jsonb WHERE code=$1',[c,JSON.stringify(state)]);await client.query('COMMIT');return reply({error:err.message},err.status);}throw err;
  }
  await client.query('UPDATE race_rooms SET state=$2::jsonb, expires_at=$3 WHERE code=$1',[c,JSON.stringify(state),new Date(now+(state.closed?60000:TTL))]);
  await client.query('COMMIT');return reply(response);
 }catch(error){if(client)try{await client.query('ROLLBACK');}catch{};if(error instanceof RoomError)return reply({error:error.message},error.status);console.error('Room API:',error?.message||'error');return reply({error:'Multiplayer server temporarily unavailable. Try again.'},503);}finally{client?.release();}
}
