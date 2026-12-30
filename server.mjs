import http from 'node:http';
import {createReadStream, existsSync, statSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {createState,updateState,snapshot,RoomError,TTL} from './netlify/lib/room-core.mjs';

const rooms=new Map(), attempts=new Map();
const MAX_ROOMS=200, MAX_BODY=48000, MAX_ATTEMPTS=18, WINDOW=10*60*1000;
const token=()=>randomBytes(32).toString('hex');
const code=()=>Array.from(randomBytes(8),n=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n%32]).join('');
function sweep(now=Date.now()){
  for(const [id,r] of rooms) if(r.expires<=now||r.state.closed||r.state.players.every(p=>now-p.seen>30000))rooms.delete(id);
  for(const [ip,r] of attempts)if(r.until<=now)attempts.delete(ip);
}
setInterval(sweep,15000).unref();
function reply(res,status,payload){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify(payload));
}
async function bodyOf(req){
  const chunks=[];let size=0;
  for await(const chunk of req){
    size+=chunk.length;if(size>MAX_BODY)throw new RoomError('Request too large',413);
    chunks.push(chunk);
  }
  try{const b=JSON.parse(Buffer.concat(chunks).toString());if(!b||typeof b!=='object'||Array.isArray(b))throw Error();return b;}catch{throw new RoomError('Invalid JSON');}
}
async function room(req,res){
  if(req.method==='GET')return reply(res,200,{service:'Pixel Race Friendlies',protocol:1,status:'online'});
  if(req.method!=='POST')return reply(res,405,{error:'Method not allowed'});
  if(!String(req.headers['content-type']||'').startsWith('application/json'))return reply(res,415,{error:'Expected JSON'});
  const b=await bodyOf(req),now=Date.now();
  if(b.op==='create'||b.op==='join'){
    // A bounded per-client creation/join budget; active race polling remains unrestricted.
    const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress||'unknown').split(',')[0].trim().slice(0,100);
    let a=attempts.get(ip);
    if(!a||a.until<=now){if(attempts.size>=5000)attempts.delete(attempts.keys().next().value);a={count:0,until:now+WINDOW};attempts.set(ip,a);}
    if(++a.count>MAX_ATTEMPTS)return reply(res,429,{error:'Too many room attempts. Try again shortly.'});
  }
  if(b.op==='create'){
    sweep(now);if(rooms.size>=MAX_ROOMS)return reply(res,503,{error:'All rooms are busy. Try again shortly.'});
    let c;do{c=code()}while(rooms.has(c));
    const t=token(),state=createState(b,c,t,now);rooms.set(c,{state,expires:now+TTL});
    return reply(res,200,snapshot(state,t,now,true));
  }
  const c=String(b.code??'').trim().toUpperCase();
  if(!/^[A-Z2-9]{8}$/.test(c))return reply(res,400,{error:'Invalid room code'});
  const entry=rooms.get(c);
  if(!entry||entry.expires<=now)return reply(res,410,{error:'Room not found or expired'});
  const answer=updateState(entry.state,b,token(),now);
  entry.expires=now+(entry.state.closed?60000:TTL);
  return reply(res,200,answer);
}
const files={
  '/':['public/index.html','text/html; charset=utf-8'],
  '/index.html':['public/index.html','text/html; charset=utf-8'],
  '/fit-assets.js':['public/fit-assets.js','text/javascript; charset=utf-8'],
  '/catalog-assets.js':['public/catalog-assets.js','text/javascript; charset=utf-8']
};
const server=http.createServer(async(req,res)=>{
  const pathname=(req.url||'/').split('?')[0];
  try {
    if(pathname==='/room')return await room(req,res);
    if(pathname==='/health')return reply(res,200,{ok:true});
    if(!['GET','HEAD'].includes(req.method))return reply(res,405,{error:'Method not allowed'});
    if(!Object.hasOwn(files,pathname)){res.writeHead(404);return res.end('Not found');}
    let [file,type]=files[pathname];const h={'Content-Type':type,'Cache-Control':type.startsWith('text/html')?'no-cache':'public,max-age=3600','X-Content-Type-Options':'nosniff','Vary':'Accept-Encoding'};
    if(/(?:^|,|\s)gzip(?:,|;|\s|$)/.test(req.headers['accept-encoding']||'')&&existsSync(file+'.gz')){file+='.gz';h['Content-Encoding']='gzip';}
    h['Content-Length']=statSync(file).size;
    res.writeHead(200,h);if(req.method==='HEAD')return res.end();createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  }catch(e){if(res.headersSent)return res.destroy();if(e instanceof RoomError)return reply(res,e.status,{error:e.message});console.error('Request error:',e.message);reply(res,500,{error:'Server error. Try again.'});}
});
server.requestTimeout=10000;
server.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('Pixel Race online'));
