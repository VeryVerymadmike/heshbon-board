/* Login and progress for the board. Bindings: DB (D1), PEPPER (secret), ORIGIN (allowed site).
   Parent accounts are added straight in the database, so the service has no sign-up. */
const MIN=60e3,DAY=864e5,TTL={student:180*DAY,parent:30*DAY};
const enc=new TextEncoder(),hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const mac=async(env,text)=>hex(await crypto.subtle.sign('HMAC',await crypto.subtle.importKey('raw',enc.encode(env.PEPPER),{name:'HMAC',hash:'SHA-256'},false,['sign']),enc.encode(text)));
const random=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
class Fail extends Error{constructor(status,code,extra){super(code);this.status=status;this.extra=extra}}
const need=(ok,code='bad_input',status=400)=>{if(!ok)throw new Fail(status,code)};

export const phoneOf=v=>{let d=String(v??'').replace(/\D/g,'').replace(/^00/,'');if(d.startsWith('972'))d='0'+d.slice(3).replace(/^0/,'');need(/^0\d{8,9}$/.test(d),'bad_phone');return d};
const pinOf=v=>{const p=String(v??'');need(/^\d{4,8}$/.test(p),'bad_pin');return p};
const text=(v,max)=>{need(typeof v==='string'&&v.trim()&&v.length<=max);return v.trim()};
const int=(v,max)=>{need(Number.isInteger(v)&&v>=0&&v<=max);return v};

/* The attempt is counted before the PIN is looked at, so parallel guesses cannot slip through. */
async function attempt(env,k,limit,now){
  const row=await env.DB.prepare(`INSERT INTO tries(k,fails,until,at) VALUES(?1,1,0,?2) ON CONFLICT(k) DO UPDATE SET
    fails=CASE WHEN at<?2-${DAY} THEN 1 ELSE fails+1 END,
    until=CASE WHEN at>=?2-${DAY} AND fails+1>=?3 THEN ?2+min(${DAY},${15*MIN}*(1<<min(fails+1-?3,7))) ELSE 0 END,
    at=?2 WHERE until<=?2 RETURNING fails`).bind(k,now,limit).first();
  if(!row){const r=await env.DB.prepare('SELECT until FROM tries WHERE k=?').bind(k).first();throw new Fail(429,'locked',{minutes:Math.max(1,Math.ceil(((r?.until||now)-now)/MIN))})}}

async function session(env,user,now){
  const token=random(32);
  await env.DB.batch([env.DB.prepare('DELETE FROM sessions WHERE expires<?').bind(now),
    env.DB.prepare('INSERT INTO sessions(token,user,expires) VALUES(?,?,?)').bind(await mac(env,'token:'+token),user.id,now+TTL[user.role])]);
  return{token,role:user.role,id:user.id,courses:JSON.parse(user.courses)}}
async function who(req,env,role,now){
  const t=/^Bearer ([0-9a-f]{64})$/.exec(req.headers.get('Authorization')||'')?.[1];need(t,'signed_out',401);
  const k=await mac(env,'token:'+t),u=await env.DB.prepare('SELECT u.id,u.role,u.phone,u.courses,s.expires FROM sessions s JOIN users u ON u.id=s.user WHERE s.token=? AND s.expires>?').bind(k,now).first();
  need(u,'signed_out',401);need(u.role===role,'forbidden',403);
  if(u.expires-now<TTL[role]-DAY)await env.DB.prepare('UPDATE sessions SET expires=? WHERE token=?').bind(now+TTL[role],k).run();
  return{...u,session:k}}
async function addStudent(env,name,phone,pin,courses,now){
  const id=random(8);
  try{await env.DB.prepare("INSERT INTO users(id,role,name,tail,phone,pin,courses,created) VALUES(?,'student',?,?,?,?,?,?)").bind(id,name,phone.slice(-3),await mac(env,'phone:'+phone),await mac(env,`pin:${id}:${pin}`),JSON.stringify(courses),now).run()}
  catch(e){if(/UNIQUE/i.test(e.message))throw new Fail(409,'exists');throw e}
  return{id}}
const student=(env,id)=>env.DB.prepare("SELECT id,phone FROM users WHERE id=? AND role='student'").bind(String(id)).first();

const courseOf=(u,c)=>{need(JSON.parse(u.courses).includes(c),'no_course',403);return c};

const routes={
  async 'POST /login'(req,env,b,now){
    const phone=await mac(env,'phone:'+phoneOf(b.phone)),pin=pinOf(b.pin),ip=await mac(env,'ip:'+(req.headers.get('CF-Connecting-IP')||''));
    await attempt(env,'ip:'+ip,20,now);await attempt(env,'phone:'+phone,5,now);
    const u=await env.DB.prepare('SELECT id,role,pin,courses FROM users WHERE phone=?').bind(phone).first();
    const given=await mac(env,`pin:${u?.id||'none'}:${pin}`);
    need(u&&u.pin===given,'wrong_login',401);
    await env.DB.batch([env.DB.prepare('DELETE FROM tries WHERE k=?').bind('phone:'+phone),env.DB.prepare('UPDATE tries SET fails=max(0,fails-1),until=0 WHERE k=?').bind('ip:'+ip),env.DB.prepare('DELETE FROM tries WHERE at<? AND until<?').bind(now-2*DAY,now)]);
    return session(env,u,now)},
  async 'POST /logout'(req,env,b,now){const u=await who(req,env,'parent',now);await env.DB.prepare('DELETE FROM sessions WHERE token=?').bind(u.session).run();return{}},

  async 'POST /me/pin'(req,env,b,now){ // a parent's own code; their other devices are signed out
    const u=await who(req,env,'parent',now),pin=pinOf(b.pin);await attempt(env,'phone:'+u.phone,5,now);
    const r=await env.DB.prepare('UPDATE users SET pin=? WHERE id=? AND pin=?').bind(await mac(env,`pin:${u.id}:${pin}`),u.id,await mac(env,`pin:${u.id}:${pinOf(b.old)}`)).run();need(r.meta.changes===1,'wrong_login',403);
    await env.DB.batch([env.DB.prepare('DELETE FROM sessions WHERE user=? AND token<>?').bind(u.id,u.session),env.DB.prepare('DELETE FROM tries WHERE k=?').bind('phone:'+u.phone)]);return{}},

  async 'GET /progress'(req,env,b,now){
    const u=await who(req,env,'student',now),course=courseOf(u,new URL(req.url).searchParams.get('course'));
    const[s,d]=await env.DB.batch([env.DB.prepare('SELECT body FROM state WHERE user=? AND course=?').bind(u.id,course),env.DB.prepare('SELECT topic FROM done WHERE user=? AND course=?').bind(u.id,course)]);
    return{id:u.id,state:s.results[0]?JSON.parse(s.results[0].body):null,done:d.results.map(x=>x.topic)}},
  async 'POST /progress'(req,env,b,now){
    const u=await who(req,env,'student',now),course=courseOf(u,b.course),run=[];
    need(Array.isArray(b.done)&&b.done.length<=300&&Array.isArray(b.results)&&b.results.length<=100);
    if(b.state){const s=b.state,at=Math.min(int(s.at,1e14),now);
      need(typeof s.topic==='string'&&s.topic.length<=120&&['show','ex','ask','done','free'].includes(s.phase));
      run.push(env.DB.prepare('INSERT INTO state(user,course,body,at) VALUES(?,?,?,?) ON CONFLICT(user,course) DO UPDATE SET body=excluded.body,at=excluded.at WHERE excluded.at>state.at')
        .bind(u.id,course,JSON.stringify({topic:s.topic,phase:s.phase,q:int(s.q,999),wrong:int(s.wrong,999),at}),at))}
    if(b.done.length)run.push(env.DB.prepare('INSERT OR IGNORE INTO done(user,course,topic) SELECT ?,?,value FROM json_each(?)').bind(u.id,course,JSON.stringify(b.done.map(t=>text(t,120)))));
    if(b.results.length){
      const rows=b.results.map(r=>({id:text(r.id,40),topic:text(r.topic,120),q:int(r.q,999),wrong:int(r.wrong,999),shown:r.shown?1:0,at:Math.min(int(r.at,1e14),now)}));
      const{n}=await env.DB.prepare('SELECT count(*) n FROM results WHERE user=?').bind(u.id).first();need(n<20000,'full',409);
      run.push(env.DB.prepare(`INSERT OR IGNORE INTO results(user,id,course,topic,q,wrong,shown,at) SELECT ?,value->>'id',?,value->>'topic',value->>'q',value->>'wrong',value->>'shown',value->>'at' FROM json_each(?)`).bind(u.id,course,JSON.stringify(rows)))}
    if(run.length)await env.DB.batch(run);
    return{}},

  async 'GET /report'(req,env,b,now){
    await who(req,env,'parent',now);
    const[u,s,d,r]=await env.DB.batch(["SELECT id,name,tail,courses FROM users WHERE role='student' ORDER BY created",'SELECT user,course,body FROM state','SELECT user,course,topic FROM done','SELECT user,course,topic,q,wrong,shown,at FROM results ORDER BY at'].map(x=>env.DB.prepare(x)));
    const of=(t,id)=>t.results.filter(x=>x.user===id).map(({user,...x})=>x);
    return{students:u.results.map(x=>({...x,courses:JSON.parse(x.courses),state:of(s,x.id).map(y=>({course:y.course,...JSON.parse(y.body)})),done:of(d,x.id),results:of(r,x.id)}))}},
  async 'POST /students'(req,env,b,now){
    await who(req,env,'parent',now);
    const{n}=await env.DB.prepare('SELECT count(*) n FROM users').first();need(n<30,'full',409);
    need(Array.isArray(b.courses)&&b.courses.length<=20);return addStudent(env,text(b.name,30),phoneOf(b.phone),pinOf(b.pin),b.courses.map(c=>text(c,40)),now)},
  async 'POST /students/pin'(req,env,b,now){ // also signs the student out and lifts a lock
    await who(req,env,'parent',now);const u=await student(env,b.id);need(u,'not_found',404);const pin=pinOf(b.pin);
    await env.DB.batch([env.DB.prepare('UPDATE users SET pin=? WHERE id=?').bind(await mac(env,`pin:${u.id}:${pin}`),u.id),env.DB.prepare('DELETE FROM sessions WHERE user=?').bind(u.id),env.DB.prepare('DELETE FROM tries WHERE k=?').bind('phone:'+u.phone)]);return{}},
  async 'POST /students/remove'(req,env,b,now){
    await who(req,env,'parent',now);const u=await student(env,b.id);need(u,'not_found',404);
    await env.DB.batch([...['sessions','state','done','results'].map(t=>env.DB.prepare(`DELETE FROM ${t} WHERE user=?`).bind(u.id)),env.DB.prepare('DELETE FROM users WHERE id=?').bind(u.id)]);return{}},
};

export default{async fetch(req,env){
  const origin=req.headers.get('Origin'),H={'Access-Control-Allow-Origin':env.ORIGIN,Vary:'Origin','Cache-Control':'no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff'};
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...H,'Access-Control-Allow-Methods':'GET,POST','Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Max-Age':'86400'}});
  const send=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:H});
  try{
    need(!origin||origin===env.ORIGIN,'forbidden',403);
    const f=routes[`${req.method} ${new URL(req.url).pathname}`];need(f,'not_found',404);
    let b={};if(req.method==='POST'){const raw=await req.text();need(raw.length<=60000,'too_big',413);try{b=JSON.parse(raw||'{}')}catch{need(false)}need(b&&typeof b==='object')}
    return send(await f(req,env,b,Date.now()))
  }catch(e){if(e instanceof Fail)return send({error:e.message,...e.extra},e.status);console.error(e.message);return send({error:'server'},500)}
}};
