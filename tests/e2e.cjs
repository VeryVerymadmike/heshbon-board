/* Needs tests/server.js on 8787, and the site on 8080 with window.API set to http://localhost:8787/api */
const{chromium,devices}=require('playwright');const A='http://localhost:8787/api',S='http://localhost:8080/';
let bad=0;const ok=(n,c,x='')=>{console.log(c?'ok  ':'FAIL',n,c?'':x);if(!c)bad++};
const post=(p,b,t,h={})=>fetch(A+p,{method:'POST',headers:{...(t&&{Authorization:'Bearer '+t}),...h},body:JSON.stringify(b)}).then(async r=>({s:r.status,b:await r.json()}));
const get=(p,t)=>fetch(A+p,{headers:{Authorization:'Bearer '+t}}).then(async r=>({s:r.status,b:await r.json()}));
(async()=>{
const br=await chromium.launch(),errs=[];const ctx=async()=>{const c=await br.newContext({...devices['iPhone 13']});const p=await c.newPage();await p.addInitScript(()=>sessionStorage.setItem('subject','math'));p.on('pageerror',e=>errs.push(e.message));return p};
const P=await ctx();
await P.goto(S+'parent.html');
await P.fill('[name=phone]','+972 50-1112222');await P.fill('[name=pin]','6543');await P.click('form button');await P.waitForSelector('.manage>summary');await P.click('.manage>summary');
ok('black button is last',await P.evaluate(()=>document.querySelector('.manage').lastChild.textContent==='הוספת משפחה חדשה'));await P.click('text=הוספת משפחה חדשה');await P.fill('[name=name]','תלמיד');await P.fill('[name=phone]','0523334444');await P.fill('[name=pin]','2468');await P.fill('[name=parentPhone]','0507770001');await P.fill('[name=parentPin]','5151');await P.check('[name=c0]');await P.click('form.card button');await P.waitForSelector('text=המשפחה נוספה');ok('family added',(await P.locator('.manage section').count())===2);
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
await P.reload();await P.waitForSelector('section');/* second and third are the Bible and science exams */const t=await P.textContent('section'),rows=await P.$$eval('.topic',e=>[e[0],e[3]].map(x=>x.className+x.querySelectorAll('.bar i').length));await P.click('.manage>summary');
ok('scored orange, unscored empty',t.includes(': 1 מתוך 102')&&rows.join()==='topic0,topic b1',rows.join()+t.slice(0,200));await P.screenshot({path:'/tmp/t/parent.png',fullPage:true});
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
await post('/students/remove',{id:(await get('/report',pt)).b.students.find(s=>s.name==='ב').id},pt);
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
// families
const fam=async(phone,pin)=>(await post('/login',{phone,pin})).b.token,kid=async n=>(await get('/report',pt)).b.students.find(s=>s.name===n);
const child=(name,phone)=>({name,phone,pin:'1212',courses:['ratio']}),add=(name,phone,parentPhone,parentPin)=>post('/families',{...child(name,phone),parentPhone,parentPin},pt);
ok('parent needs a code',(await add('ג','0528880001','0507770002','')).b.error==='bad_pin'&&!await kid('ג'));
ok('second family',(await add('ג','0528880001','0507770002','6262')).s===200);
ok('known parent is refused',(await add('ה','0528880003','0507770002','9999')).b.error==='parent_exists'&&(await add('ה','0528880003','0523334444','1111')).b.error==='parent_exists'&&!await kid('ה'));
ok('one phone for both',(await add('ה','0528880003','0528880003','1111')).b.error==='same_phone');
ok('second parent',(await post('/parents',{id:(await kid('ג')).id,parentPhone:'0507770003',parentPin:'7373'},pt)).s===200);
await P.reload();await P.click('.manage>summary');const G=P.locator('.manage section').last();await G.locator('text=הוספת אח/אחות').click();await P.fill('[name=name]','ד');await P.fill('[name=phone]','0528880002');await P.fill('[name=pin]','1212');await P.check('[name=c0]');await P.click('form.card button');await P.waitForSelector('text=נוסף למשפחה');
ok('sibling joins both parents',(await kid('ד')).parents.length===2&&(await P.locator('.manage section').count())===3);
const f2=await fam('0507770002','6262'),r2=(await get('/report',f2)).b;
ok('family sees only its children',r2.manager===false&&r2.students.map(s=>s.name).join()==='ג,ד'&&!('tail'in r2.students[0])&&!('parents'in r2.students[0]));
const first=(await get('/report',pt)).b.students.find(s=>s.name==='תלמיד');
ok('family cannot manage',(await Promise.all([post('/students',{},f2),post('/families',{},f2),post('/pin',{id:first.id,pin:'1111'},f2),post('/students/remove',{id:first.id},f2),post('/parents',{id:first.id,parentPhone:'0507770002'},f2),post('/parents/remove',{id:'p0',child:first.id},f2)])).every(x=>x.s===403));
ok('manager code cannot be reset here',(await post('/pin',{id:'p0',pin:'1111'},pt)).s===404);
const F=await ctx();await F.goto(S+'parent.html');await F.fill('[name=phone]','0507770002');await F.fill('[name=pin]','6262');await F.click('form button');await F.waitForSelector('section');ok('family page has no tools',await F.locator('section').count()===2&&await F.locator('.manage').count()===0&&!(await F.textContent('main')).includes('תלמיד'));
ok('new parent sees all the children',(await get('/report',await fam('0507770003','7373'))).b.students.length===2);
const [x1,x2]=(await kid('ג')).parents;ok('one parent can go, the last stays',(await post('/parents/remove',{id:x2.id},pt)).s===200&&(await post('/parents/remove',{id:x1.id},pt)).b.error==='last_parent'&&(await post('/login',{phone:'0507770003',pin:'7373'})).s===401);
await post('/students/remove',{id:(await kid('ג')).id},pt);ok('family stays with one child',(await get('/report',f2)).b.students.length===1);
await post('/students/remove',{id:(await kid('ד')).id},pt);ok('family goes with its last child',(await get('/report',f2)).s===401);
await P.reload();await P.waitForSelector('.manage>summary');await P.click('.manage>summary');const mineBox=P.locator('.manage section').last();await mineBox.locator('text=קוד חדש').last().click();await P.fill('.manage section [name=pin]','1357');await P.click('.manage section form button');await P.waitForSelector('text=הקוד הוחלף');
ok('old session ended',(await get('/progress?course=ratio',kt)).s===401);ok('new pin works',(await post('/login',{phone:'0523334444',pin:'1357'})).s===200);
await K.reload();await K.waitForSelector('#login');ok('asked to sign in again',true);
await mineBox.locator('button:text-is("מחיקה")').last().click();await P.click('text=למחוק לתמיד');await P.waitForSelector('text=נמחק.');ok('removed',(await get('/report',pt)).b.students.length===0);
ok('no page errors',!errs.length,errs.join());
// site with no service configured works as before
const N=await ctx();await N.route('**/account.js',async r=>{const x=await r.fetch();r.fulfill({response:x,body:(await x.text()).replace(/window\.API='[^']*'/,"window.API=''")})});await N.goto(S);await N.click('#go');await N.waitForTimeout(500);ok('works unconfigured',!(await N.$('#login')));
await br.close();console.log(bad?bad+' failed':'all passed')})().catch(e=>{console.error(e);process.exit(1)});
