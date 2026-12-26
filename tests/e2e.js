/* Needs tests/server.js on 8787, and the site on 8080 with window.API set to http://localhost:8787/api */
const{chromium,devices}=require('playwright');const A='http://localhost:8787/api',S='http://localhost:8080/';
let bad=0;const ok=(n,c,x='')=>{console.log(c?'ok  ':'FAIL',n,c?'':x);if(!c)bad++};
const post=(p,b,t,h={})=>fetch(A+p,{method:'POST',headers:{...(t&&{Authorization:'Bearer '+t}),...h},body:JSON.stringify(b)}).then(async r=>({s:r.status,b:await r.json()}));
const get=(p,t)=>fetch(A+p,{headers:{Authorization:'Bearer '+t}}).then(async r=>({s:r.status,b:await r.json()}));
(async()=>{
const br=await chromium.launch(),errs=[];const ctx=async()=>{const c=await br.newContext({...devices['iPhone 13']});const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));return p};
const P=await ctx();
await P.goto(S+'parent.html');
await P.fill('[name=phone]','+972 50-1112222');await P.fill('[name=pin]','6543');await P.click('form button');await P.waitForSelector('summary');await P.click('summary');
await P.fill('[name=name]','תלמיד');await P.fill('[name=phone]','0523334444');await P.fill('[name=pin]','2468');await P.check('[name=c0]');await P.click('form.card button');await P.waitForSelector('section');
// phone with earlier progress
const K=await ctx();await K.route('**/account.js',r=>r.abort());await K.goto(S);
await K.evaluate(()=>localStorage.setItem('board-state',JSON.stringify({topic:'איך כותבים יחס',phase:'ask',q:1,wrong:0,done:['מה זה יחס'],ink:'[]',at:Date.now()-1e6})));
await K.unroute('**/account.js');console.log('expected while account.js is blocked:',errs.splice(0).join());await K.goto(S);await K.waitForSelector('#login');
await K.fill('[name=phone]','052-333-4444');await K.fill('[name=pin]','1111');await K.click('#login button');await K.waitForFunction(()=>document.querySelector('#login p').textContent);
ok('wrong pin text',(await K.textContent('#login p')).includes('לא נכונים'));
await K.screenshot({path:'/tmp/t/login.png'});
await K.fill('[name=pin]','2468');await K.click('#login button');await K.waitForFunction(()=>!document.querySelector('#login')&&localStorage.getItem('board-token')&&document.querySelector('#go')?.textContent==='ממשיכים');
ok('progress kept',(await K.textContent('#zone')).includes('תרגיל 2'),await K.textContent('#zone'));
await K.waitForTimeout(1500);
ok('tick kept',(await K.textContent('#topic')).includes('✓ מה זה יחס'));
// solve first idea's exercise after one mistake
await K.selectOption('#topic','0');await K.click('#go');await K.click('#go');await K.fill('#boxes input','5');await K.click('#go');await K.fill('#boxes input','3');
await K.context().setOffline(true);await K.click('#go');await K.waitForTimeout(3500);
ok('queued offline',(await K.evaluate(()=>JSON.parse(localStorage.getItem('board-queue')).length))===1);
await K.context().setOffline(false);await K.waitForFunction(()=>!localStorage.getItem('board-queue'),null,{timeout:8000});ok('sent when online',true);
await P.reload();await P.waitForSelector('section');const t=await P.textContent('section'),rows=await P.$$eval('.topic',e=>e.slice(0,2).map(x=>x.className+x.querySelectorAll('.bar i').length));await P.click('summary');
ok('scored orange, unscored empty',t.includes(': 1 מתוך 102')&&rows.join()==='topic b1,topic0',rows.join()+t.slice(0,200));await P.screenshot({path:'/tmp/t/parent.png',fullPage:true});
// second device gets the progress
const K2=await ctx();await K2.goto(S);await K2.fill('[name=phone]','0523334444');await K2.fill('[name=pin]','2468');await K2.click('#login button');await K2.waitForFunction(()=>document.querySelector('#go')?.textContent==='ממשיכים'&&!document.querySelector('#login'));
ok('second device resumes',(await K2.textContent('#zone')).includes('מה זה יחס'));
// access rules
const kt=await K.evaluate(()=>JSON.parse(localStorage.getItem('board-token'))),pt=await P.evaluate(()=>localStorage.getItem('parent-token'));
ok('student cannot read report',(await get('/report',kt)).s===403);ok('no token',(await get('/report','')).s===401);ok('parent not student',(await get('/progress?course=ratio',pt)).s===403);
ok('student cannot add',(await post('/students',{name:'x',phone:'0529999999',pin:'1234'},kt)).s===403);
ok('no sign-up',(await post('/setup',{code:'x',people:[]})).s===403);
ok('second parent sees report',(await get('/report',(await post('/login',{phone:'0501113333',pin:'6543'})).b.token)).b.students.length===1);
ok('add second child',(await post('/students',{name:'ב',phone:'0525556666',pin:'8642',courses:[]},pt)).s===200);
const C=await ctx();await C.goto(S);await C.evaluate(()=>localStorage.setItem('board-state',JSON.stringify({topic:'',phase:'free',at:5,done:[]})));await C.fill('[name=phone]','0525556666');await C.fill('[name=pin]','8642');await C.click('#login button');await C.waitForSelector('text=עוד לא מוכנים');await C.reload();await C.waitForSelector('text=עוד לא מוכנים');ok('child without lessons',(await C.evaluate(()=>localStorage.getItem('board-user')))===null);
const ct=await C.evaluate(()=>JSON.parse(localStorage.getItem('board-token')));ok('lessons kept apart',(await get('/progress?course=ratio',ct)).s===403&&(await post('/progress',{course:'ratio',done:[],results:[]},ct)).s===403);
await post('/students/remove',{id:(await get('/report',pt)).b.students[1].id},pt);
const mine=await P.$$('details>form.card');await mine[1].$eval('[name=old]',e=>e.value='0000');await mine[1].$eval('[name=pin]',e=>e.value='7777');await (await mine[1].$('button')).click();await P.waitForFunction(()=>document.querySelectorAll('.msg')[1].textContent.includes('לא נכונים'));
await mine[1].$eval('[name=old]',e=>e.value='6543');await (await mine[1].$('button')).click();await P.waitForFunction(()=>document.querySelectorAll('.msg')[1].textContent.includes('הוחלף'));ok('own pin changed',(await post('/login',{phone:'0501112222',pin:'7777'})).s===200);
ok('foreign origin',(await post('/login',{phone:'0523334444',pin:'2468'},'',{Origin:'https://evil.example'})).s===403);
ok('malformed',(await post('/progress',{course:'ratio',done:'x',results:[]},kt)).s===400);
const rep=JSON.stringify((await get('/report',pt)).b);ok('no numbers or pins in report',!rep.includes('3334444')&&!rep.includes('2468'));
const dup={course:'ratio',done:[],results:[{id:'a',topic:'t',q:0,wrong:0,shown:false,at:1}]};await post('/progress',dup,kt);await post('/progress',dup,kt);
ok('no duplicates',(await get('/report',pt)).b.students[0].results.filter(r=>r.id==='a').length<=1&&(await get('/report',pt)).b.students[0].results.length===2);
// guessing, in parallel
const g=await Promise.all([...Array(12)].map((_,i)=>post('/login',{phone:'0523334444',pin:String(3000+i)})));
ok('5 guesses then lock',g.filter(x=>x.s===401).length===5&&g.filter(x=>x.s===429).length===7,JSON.stringify(g.map(x=>x.s)));
ok('right pin locked too',(await post('/login',{phone:'0523334444',pin:'2468'})).s===429);
ok('signed-in phone still works',(await get('/progress?course=ratio',kt)).s===200);
// new pin unlocks and signs out
await P.click('text=קוד חדש');await P.fill('details>div [name=pin]','1357');await P.click('details>div form button');await P.waitForSelector('text=הקוד הוחלף');
ok('old session ended',(await get('/progress?course=ratio',kt)).s===401);ok('new pin works',(await post('/login',{phone:'0523334444',pin:'1357'})).s===200);
await K.reload();await K.waitForSelector('#login');ok('asked to sign in again',true);
await P.click('text=מחיקה');await P.click('text=למחוק לתמיד');await P.waitForFunction(()=>!document.querySelector('section'));ok('removed',(await get('/report',pt)).b.students.length===0);
ok('no page errors',!errs.length,errs.join());
// site with no service configured works as before
const N=await ctx();await N.route('**/account.js',async r=>{const x=await r.fetch();r.fulfill({response:x,body:(await x.text()).replace(/window\.API='[^']*'/,"window.API=''")})});await N.goto(S);await N.click('#go');await N.waitForTimeout(500);ok('works unconfigured',!(await N.$('#login')));
await br.close();console.log(bad?bad+' failed':'all passed')})().catch(e=>{console.error(e);process.exit(1)});
