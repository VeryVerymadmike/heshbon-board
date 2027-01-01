/* Login and progress for the board. db: {q(text,params) -> rows, tx([[text,params],...]) -> rows of each}.
   Phone numbers and PINs are kept only as keyed hashes. The key is made once and stays in the database. */
export const ORIGIN='https://veryverymadmike.github.io';
/* SHA-256 of the one-time code that adds the first accounts; it works only while there are none. */
const SETUP='1f1eea02b73b1d835e487efeafd492738463bca5341714743a52e9ee3b420c01';
const SCHEMA=[
  "CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, role TEXT NOT NULL CHECK(role IN('parent','student')), name TEXT NOT NULL, tail TEXT NOT NULL, phone TEXT NOT NULL UNIQUE, pin TEXT NOT NULL, courses TEXT NOT NULL DEFAULT '[]', created FLOAT8 NOT NULL)",
  "CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, usr TEXT NOT NULL, expires FLOAT8 NOT NULL)",
  "CREATE TABLE IF NOT EXISTS tries(k TEXT PRIMARY KEY, fails INT NOT NULL, until FLOAT8 NOT NULL, at FLOAT8 NOT NULL)",
  "CREATE TABLE IF NOT EXISTS state(usr TEXT NOT NULL, course TEXT NOT NULL, body TEXT NOT NULL, at FLOAT8 NOT NULL, PRIMARY KEY(usr,course))",
  "CREATE TABLE IF NOT EXISTS done(usr TEXT NOT NULL, course TEXT NOT NULL, topic TEXT NOT NULL, PRIMARY KEY(usr,course,topic))",
  "CREATE TABLE IF NOT EXISTS results(usr TEXT NOT NULL, id TEXT NOT NULL, course TEXT NOT NULL, topic TEXT NOT NULL, q INT NOT NULL, wrong INT NOT NULL, shown INT NOT NULL, at FLOAT8 NOT NULL, PRIMARY KEY(usr,id))",
  /* families: a parent sees the children linked to them; managers see and manage everyone */
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS manager INT NOT NULL DEFAULT 0",
  "CREATE TABLE IF NOT EXISTS family(parent TEXT NOT NULL, child TEXT NOT NULL, PRIMARY KEY(parent,child))",
  // once: the accounts from before there were families are one family, and its parents are the managers
  "UPDATE users SET manager=1 WHERE role='parent' AND NOT EXISTS(SELECT 1 FROM meta WHERE k='families')",
  "INSERT INTO family(parent,child) SELECT p.id,c.id FROM users p,users c WHERE p.role='parent' AND c.role='student' AND NOT EXISTS(SELECT 1 FROM meta WHERE k='families') ON CONFLICT DO NOTHING",
  "INSERT INTO meta(k,v) SELECT 'families','1' WHERE EXISTS(SELECT 1 FROM users) ON CONFLICT DO NOTHING",
  /* tries: the answers given, a list. round: which time the test was taken; rounds holds the current one, from the first restart on */
  "ALTER TABLE results ADD COLUMN IF NOT EXISTS tries TEXT",
  "ALTER TABLE results ADD COLUMN IF NOT EXISTS round INT NOT NULL DEFAULT 0",
  "CREATE TABLE IF NOT EXISTS rounds(usr TEXT NOT NULL, course TEXT NOT NULL, topic TEXT NOT NULL, n INT NOT NULL, at FLOAT8 NOT NULL, PRIMARY KEY(usr,course,topic))"];
export async function open(db){ // tables and key, on the first request of each instance
  const make=()=>db.tx([...SCHEMA.map(t=>[t,[]]),["INSERT INTO meta(k,v) VALUES('key',$1) ON CONFLICT DO NOTHING",[random(32)]]]);
  try{await make()}catch{await make()} // two first requests at once can collide
  return{db,PEPPER:(await db.q("SELECT v FROM meta WHERE k='key'",[]))[0].v}}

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
  const row=(await env.db.q(`INSERT INTO tries(k,fails,until,at) VALUES($1,1,0,$2::float8) ON CONFLICT(k) DO UPDATE SET
    fails=CASE WHEN tries.at<$2-${DAY} THEN 1 ELSE tries.fails+1 END,
    until=CASE WHEN tries.at>=$2-${DAY} AND tries.fails+1>=$3::int THEN $2+least(${DAY},${15*MIN}*power(2,least(tries.fails+1-$3,7))) ELSE 0 END,
    at=$2 WHERE tries.until<=$2 RETURNING fails`,[k,now,limit]))[0];
  if(!row){const r=(await env.db.q('SELECT until FROM tries WHERE k=$1',[k]))[0];throw new Fail(429,'locked',{minutes:Math.max(1,Math.ceil(((r?.until||now)-now)/MIN))})}}

async function session(env,user,now){
  const token=random(32);
  await env.db.tx([['DELETE FROM sessions WHERE expires<$1',[now]],
    ['INSERT INTO sessions(token,usr,expires) VALUES($1,$2,$3)',[await mac(env,'token:'+token),user.id,now+TTL[user.role]]]]);
  return{token,role:user.role,id:user.id,courses:JSON.parse(user.courses)}}
async function who(req,env,role,now){
  const t=/^Bearer ([0-9a-f]{64})$/.exec(req.headers.get('Authorization')||'')?.[1];need(t,'signed_out',401);
  const k=await mac(env,'token:'+t),u=(await env.db.q('SELECT u.id,u.role,u.phone,u.courses,u.manager,s.expires FROM sessions s JOIN users u ON u.id=s.usr WHERE s.token=$1 AND s.expires>$2',[k,now]))[0];
  need(u,'signed_out',401);need(u.role===role,'forbidden',403);
  if(u.expires-now<TTL[role]-DAY)await env.db.q('UPDATE sessions SET expires=$1 WHERE token=$2',[now+TTL[role],k]);
  return{...u,session:k}}
const boss=async(req,env,now)=>{const u=await who(req,env,'parent',now);need(u.manager,'forbidden',403);return u};
async function newUser(env,role,name,phone,pin,courses,now){ // the row to insert
  const id=random(8);
  return{id,insert:["INSERT INTO users(id,role,name,tail,phone,pin,courses,created) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",[id,role,name,phone.slice(-3),await mac(env,'phone:'+phone),await mac(env,`pin:${id}:${pin}`),JSON.stringify(courses),now]]}}
const save=async(env,rows)=>{try{await env.db.tx(rows)}catch(e){if(e.code==='23505')throw new Fail(409,'exists');throw e}};
const byPhone=async(env,phone)=>(await env.db.q('SELECT id,role FROM users WHERE phone=$1',[await mac(env,'phone:'+phone)]))[0];
const student=async(env,id)=>(await env.db.q("SELECT id,phone FROM users WHERE id=$1 AND role='student'",[String(id)]))[0];
const LINK='INSERT INTO family(parent,child) VALUES($1,$2)';
/* The rows for a new child or a new parent. Everyone in a family is linked: each parent to each child. */
async function newChild(env,b,now){
  need(Array.isArray(b.courses)&&b.courses.length<=20);const phone=phoneOf(b.phone);need(!await byPhone(env,phone),'exists',409);
  return newUser(env,'student',text(b.name,30),phone,pinOf(b.pin),b.courses.map(c=>text(c,40)),now)}
async function newParent(env,b,now){
  const phone=phoneOf(b.parentPhone);need(!await byPhone(env,phone),'parent_exists',409);
  return newUser(env,'parent','parent',phone,pinOf(b.parentPin),[],now)}
const room=async env=>need((await env.db.q('SELECT count(*)::int n FROM users',[]))[0].n<200,'full',409);
/* parents, other than managers, who have no child left */
const ORPHANS="SELECT id FROM users WHERE role='parent' AND manager=0 AND NOT EXISTS(SELECT 1 FROM family WHERE parent=users.id)";
const tidy=[[`DELETE FROM sessions WHERE usr IN(${ORPHANS})`,[]],[`DELETE FROM users WHERE id IN(${ORPHANS})`,[]]];

/* the current round of a topic, in SQL */
const ROUND=(u,c,t)=>`coalesce((SELECT n FROM rounds WHERE usr=${u} AND course=${c} AND topic=${t}),0)`;
const triesOf=l=>{need(Array.isArray(l)&&l.length<=50);return l.map(x=>{need(typeof x==='string'&&x.length<=500);return x})};
/* the Bible and science pages come with the math lessons: whoever has 'ratio' has them too */
const courseOf=(u,c)=>{need(JSON.parse(u.courses).includes(['tanakh','science'].includes(c)?'ratio':c),'no_course',403);return c};

const routes={
  /* the first accounts, once */
  async 'POST /setup'(req,env,b,now){
    need(typeof b.code==='string'&&hex(await crypto.subtle.digest('SHA-256',enc.encode(b.code)))===SETUP,'forbidden',403);
    const[{n}]=await env.db.q('SELECT count(*)::int n FROM users',[]);need(n===0,'exists',409);need(Array.isArray(b.people)&&b.people.length<=10);
    const all=b.people.map(p=>{need(['parent','student'].includes(p.role));return[p.role,text(p.name,30),phoneOf(p.phone),pinOf(p.pin),(p.courses||[]).map(c=>text(c,40))]});
    const rows=await Promise.all(all.map(a=>newUser(env,...a,now)));
    await save(env,[...rows.map(r=>r.insert),["UPDATE users SET manager=1 WHERE role='parent'",[]],["INSERT INTO family(parent,child) SELECT p.id,c.id FROM users p,users c WHERE p.role='parent' AND c.role='student'",[]],["INSERT INTO meta(k,v) VALUES('families','1') ON CONFLICT DO NOTHING",[]]]);return{added:all.length}},
  async 'POST /login'(req,env,b,now){
    const phone=await mac(env,'phone:'+phoneOf(b.phone)),pin=pinOf(b.pin),ip=await mac(env,'ip:'+(req.headers.get('X-Real-IP')||''));
    await attempt(env,'ip:'+ip,20,now);await attempt(env,'phone:'+phone,5,now);
    const u=(await env.db.q('SELECT id,role,pin,courses FROM users WHERE phone=$1',[phone]))[0];
    const given=await mac(env,`pin:${u?.id||'none'}:${pin}`);
    need(u&&u.pin===given,'wrong_login',401);
    await env.db.tx([['DELETE FROM tries WHERE k=$1',['phone:'+phone]],['UPDATE tries SET fails=greatest(0,fails-1),until=0 WHERE k=$1',['ip:'+ip]],['DELETE FROM tries WHERE at<$1 AND until<$2',[now-2*DAY,now]]]);
    return session(env,u,now)},
  async 'POST /logout'(req,env,b,now){const u=await who(req,env,'parent',now);await env.db.q('DELETE FROM sessions WHERE token=$1',[u.session]);return{}},

  async 'GET /progress'(req,env,b,now){
    const u=await who(req,env,'student',now),ask=new URL(req.url).searchParams,course=courseOf(u,ask.get('course')),test=ask.get('test')||'';
    const[s,d,n,m]=await env.db.tx([['SELECT body FROM state WHERE usr=$1 AND course=$2',[u.id,course]],['SELECT topic FROM done WHERE usr=$1 AND course=$2',[u.id,course]],
      ['SELECT n FROM rounds WHERE usr=$1 AND course=$2 AND topic=$3',[u.id,course,test]],
      [`SELECT q,wrong,shown,at FROM results WHERE usr=$1 AND course=$2 AND topic=$3 AND round=${ROUND('$1','$2','$3')} ORDER BY at`,[u.id,course,test]]]);
    return{id:u.id,state:s[0]?JSON.parse(s[0].body):null,done:d.map(x=>x.topic),test:{round:n[0]?.n||0,since:m[0]?.at||0,marks:m.map(x=>[x.q,x.wrong||x.shown?0:1])}}},
  async 'POST /progress'(req,env,b,now){
    const u=await who(req,env,'student',now),course=courseOf(u,b.course),run=[];
    need(Array.isArray(b.done)&&b.done.length<=300&&Array.isArray(b.results)&&b.results.length<=100);
    if(b.state){const s=b.state,at=Math.min(int(s.at,1e14),now);
      need(typeof s.topic==='string'&&s.topic.length<=120&&['show','ex','ask','done','free'].includes(s.phase));
      run.push(['INSERT INTO state(usr,course,body,at) VALUES($1,$2,$3,$4) ON CONFLICT(usr,course) DO UPDATE SET body=excluded.body,at=excluded.at WHERE excluded.at>state.at',[u.id,course,JSON.stringify({topic:s.topic,phase:s.phase,q:int(s.q,999),wrong:int(s.wrong,999),at}),at]])}
    if(b.done.length){const known=b.test?{[text(b.test.topic,120)]:int(b.test.round,9999)}:{}; // a phone that has not heard of a restart must not mark the new test as done
      run.push([`INSERT INTO done(usr,course,topic) SELECT $1,$2,value FROM json_array_elements_text($3::json) WHERE ${ROUND('$1','$2','value')}=coalesce(($4::json->>value)::int,0) ON CONFLICT DO NOTHING`,[u.id,course,JSON.stringify(b.done.map(t=>text(t,120))),JSON.stringify(known)]])}
    if(b.results.length){
      const rows=b.results.map(r=>({id:text(r.id,40),topic:text(r.topic,120),q:int(r.q,999),wrong:int(r.wrong,999),shown:r.shown?1:0,round:int(r.round??0,9999),tries:JSON.stringify(triesOf(r.tries??[])),at:Math.min(int(r.at,1e14),now)}));
      const{n}=(await env.db.q('SELECT count(*)::int n FROM results WHERE usr=$1',[u.id]))[0];need(n<20000,'full',409);
      run.push([`INSERT INTO results(usr,id,course,topic,q,wrong,shown,round,tries,at) SELECT $1,x.id,$2,x.topic,x.q,x.wrong,x.shown,x.round,x.tries,x.at FROM json_to_recordset($3::json) AS x(id text,topic text,q int,wrong int,shown int,round int,tries text,at float8) ON CONFLICT DO NOTHING`,[u.id,course,JSON.stringify(rows)]])}
    if(run.length)await env.db.tx(run);
    return{}},

  /* a manager gets everyone, with their parents; another parent only their own children */
  async 'GET /report'(req,env,b,now){
    const me=await who(req,env,'parent',now),all=!!me.manager,ids="SELECT id FROM users WHERE role='student' AND ($2=1 OR id IN(SELECT child FROM family WHERE parent=$1))";
    const[u,s,d,r,n,f]=await env.db.tx([`SELECT id,name,tail,courses,id IN(SELECT child FROM family WHERE parent=$1) AS mine FROM users WHERE id IN(${ids}) ORDER BY mine DESC,created,id`,
      `SELECT usr AS "user",course,body FROM state WHERE usr IN(${ids})`,`SELECT usr AS "user",course,topic FROM done WHERE usr IN(${ids})`,`SELECT usr AS "user",course,topic,q,wrong,shown,round,tries,at FROM results WHERE usr IN(${ids}) ORDER BY at`,`SELECT usr AS "user",course,topic,n,at FROM rounds WHERE usr IN(${ids})`,
      'SELECT f.child AS "user",p.id,p.tail FROM family f JOIN users p ON p.id=f.parent WHERE p.manager=0 AND p.id<>$1 AND $2=1 ORDER BY p.created'].map(x=>[x,[me.id,all?1:0]]));
    const of=(t,id)=>t.filter(x=>x.user===id).map(({user,...x})=>x);
    return{manager:all,students:u.map(({tail,...x})=>({...x,...(all&&{tail,parents:of(f,x.id)}),courses:JSON.parse(x.courses),state:of(s,x.id).map(y=>({course:y.course,...JSON.parse(y.body)})),done:of(d,x.id),results:of(r,x.id).map(y=>({...y,tries:JSON.parse(y.tries||'[]')})),rounds:of(n,x.id)}))}},
  async 'POST /restart'(req,env,b,now){ // the test again, by a parent of this child or a manager. The earlier results stay
    const me=await who(req,env,'parent',now),id=String(b.id),topic=text(b.topic,120);
    const u=(await env.db.q("SELECT id,courses FROM users WHERE id=$1 AND role='student' AND ($3=1 OR id IN(SELECT child FROM family WHERE parent=$2))",[id,me.id,me.manager?1:0]))[0];need(u,'not_found',404);const course=courseOf(u,b.course);
    const n=(await env.db.q('SELECT n FROM rounds WHERE usr=$1 AND course=$2 AND topic=$3',[id,course,topic]))[0]?.n||0;
    need((await env.db.q('SELECT 1 FROM results WHERE usr=$1 AND course=$2 AND topic=$3 AND round=$4 LIMIT 1',[id,course,topic,n])).length,'waiting',409); // the last one has not been started
    await env.db.tx([['INSERT INTO rounds(usr,course,topic,n,at) VALUES($1,$2,$3,$4::int+1,$5) ON CONFLICT(usr,course,topic) DO UPDATE SET n=excluded.n,at=excluded.at WHERE rounds.n=$4::int',[id,course,topic,n,now]],['DELETE FROM done WHERE usr=$1 AND course=$2 AND topic=$3',[id,course,topic]]]);return{round:n+1}},
  async 'POST /families'(req,env,b,now){ // a parent with their first child
    await boss(req,env,now);await room(env);need(phoneOf(b.phone)!==phoneOf(b.parentPhone),'same_phone');
    const p=await newParent(env,b,now),c=await newChild(env,b,now);await save(env,[p.insert,c.insert,[LINK,[p.id,c.id]]]);return{id:c.id}},
  async 'POST /students'(req,env,b,now){ // a brother or sister of the child `sibling`; without one, a child of the managers
    await boss(req,env,now);await room(env);if(b.sibling)need(await student(env,b.sibling),'not_found',404);
    const c=await newChild(env,b,now);
    await save(env,[c.insert,b.sibling?['INSERT INTO family(parent,child) SELECT parent,$1 FROM family WHERE child=$2',[c.id,String(b.sibling)]]:['INSERT INTO family(parent,child) SELECT id,$1 FROM users WHERE manager=1',[c.id]]]);return{id:c.id}},
  async 'POST /parents'(req,env,b,now){ // another parent for the family of the child `id`
    await boss(req,env,now);await room(env);const u=await student(env,b.id);need(u,'not_found',404);const p=await newParent(env,b,now);
    await save(env,[p.insert,['INSERT INTO family(parent,child) SELECT $1,id FROM users WHERE id=$2 OR id IN(SELECT s.child FROM family f JOIN family s ON s.parent=f.parent WHERE f.child=$2)',[p.id,u.id]]]);return{}},
  async 'POST /parents/remove'(req,env,b,now){ // the only parent stays, or brothers and sisters would no longer be one family
    await boss(req,env,now);const id=String(b.id);
    const[{n}]=await env.db.q('SELECT count(DISTINCT s.parent)::int n FROM family f JOIN family s ON s.child=f.child WHERE f.parent=$1 AND s.parent<>$1',[id]);need(n>0,'last_parent',409);
    await env.db.tx([['DELETE FROM family WHERE parent=$1 AND parent IN(SELECT id FROM users WHERE manager=0)',[id]],...tidy]);return{}},
  async 'POST /pin'(req,env,b,now){ // a new code for a student or a parent; also signs them out and lifts a lock
    await boss(req,env,now);const u=(await env.db.q('SELECT id,phone FROM users WHERE id=$1 AND manager=0',[String(b.id)]))[0];need(u,'not_found',404);const pin=pinOf(b.pin);
    await env.db.tx([['UPDATE users SET pin=$1 WHERE id=$2',[await mac(env,`pin:${u.id}:${pin}`),u.id]],['DELETE FROM sessions WHERE usr=$1',[u.id]],['DELETE FROM tries WHERE k=$1',['phone:'+u.phone]]]);return{}},
  async 'POST /students/remove'(req,env,b,now){
    await boss(req,env,now);const u=await student(env,b.id);need(u,'not_found',404);
    await env.db.tx([...['sessions','state','done','results','rounds'].map(t=>[`DELETE FROM ${t} WHERE usr=$1`,[u.id]]),['DELETE FROM family WHERE child=$1',[u.id]],['DELETE FROM users WHERE id=$1',[u.id]],...tidy]);return{}},
};

export async function handle(req,env){
  const origin=req.headers.get('Origin'),H={'Access-Control-Allow-Origin':ORIGIN,Vary:'Origin','Cache-Control':'no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff'};
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...H,'Access-Control-Allow-Methods':'GET,POST','Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Max-Age':'86400'}});
  const send=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:H});
  try{
    need(!origin||origin===ORIGIN,'forbidden',403);
    const f=routes[`${req.method} ${new URL(req.url).pathname.replace(/^\/api/,'')}`];need(f,'not_found',404);
    let b={};if(req.method==='POST'){const raw=await req.text();need(raw.length<=60000,'too_big',413);try{b=JSON.parse(raw||'{}')}catch{need(false)}need(b&&typeof b==='object')}
    return send(await f(req,await env(),b,Date.now()))
  }catch(e){if(e instanceof Fail)return send({error:e.message,...e.extra},e.status);console.error(e.message);return send({error:'server'},500)}
}
