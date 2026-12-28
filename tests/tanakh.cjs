/* The subject choice and the Bible page. Needs tests/server.js on 8787, and the site on 8080 with window.API set to http://localhost:8787/api. Pictures go to $SHOTS. */
const{chromium,devices}=require('playwright');const A='http://localhost:8787/api',S='http://localhost:8080/';
let bad=0;const ok=(n,c)=>{console.log(c?'ok  ':'FAIL',n);if(!c)bad++};
const post=(p,b,t)=>fetch(A+p,{method:'POST',headers:{...(t&&{Authorization:'Bearer '+t})},body:JSON.stringify(b)}).then(r=>r.json());
(async()=>{
const br=await chromium.launch(),errs=[],open=async o=>{const c=await br.newContext({...devices['iPhone 13'],...o}),p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));return p};
const shot=(p,n,o={})=>process.env.SHOTS?p.screenshot({path:`${process.env.SHOTS}/${n}.png`,...o}):0;
const right=p=>p.click('.opt[data-k="0"]'),next=p=>p.click('#quiz .go');
const boss=(await post('/login',{phone:'0501112222',pin:'6543'})).token;
await post('/families',{name:'תלמיד',phone:'0520000009',pin:'2468',courses:['ratio'],parentPhone:'0500000009',parentPin:'5151'},boss);
// choosing
const P=await open();await P.goto(S);await P.fill('[name=phone]','0520000009');await P.fill('[name=pin]','2468');await P.click('#login button');await P.waitForSelector('#subjects');
ok('both subjects offered',(await P.$$eval('#subjects button',b=>b.map(x=>x.textContent).join()))==='מתמטיקה,תנ״ך');await shot(P,'choose');
await P.click('[data-s=math]');await P.click('#go');ok('math opens',!(await P.$('#subjects'))&&(await P.textContent('#go'))==='המשך');
await P.reload();await P.waitForTimeout(500);ok('not asked again while open',!(await P.$('#subjects')));await shot(P,'math');
await P.click('#subject');await P.waitForSelector('#subjects');await P.click('[data-s=tanakh]');await P.waitForURL('**/tanakh.html');
await P.click('#home');await P.waitForSelector('#subjects');ok('arrow leads back to the choice',true);
// station 1
for(const colorScheme of['light','dark']){const p=await open({colorScheme});await p.goto(S+'tanakh.html');await p.waitForTimeout(300);await shot(p,colorScheme+'-top');
  for(const x of await p.$$('#cards button'))await x.click();await shot(p,colorScheme+'-cards',{fullPage:true});
  const q=await p.textContent('#quiz h3');await p.click('.opt:not([data-k="0"])');
  ok('a mistake shows the card',await p.locator('#quiz .card').count()===1);await next(p);ok('and asks differently',await p.textContent('#quiz h3')!==q);
  for(let i=0;i<3;i++){await right(p);await next(p)}
  ok('station lights',await p.locator('#lamps .lit').count()===1&&await p.locator('.done').count()===1);await p.waitForTimeout(900);await shot(p,colorScheme+'-win');
  await p.reload();ok('progress kept',await p.locator('.win').count()===1);await next(p);ok('again, still lit',await p.locator('.opt').count()>1&&await p.locator('#lamps .lit').count()===1)}
const p=await open({viewport:{width:360,height:640},reducedMotion:'reduce'});await p.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new Error('blocked')}}));await p.goto(S+'tanakh.html');
ok('fits 360',await p.evaluate(()=>document.documentElement.scrollWidth<=360));ok('large targets',await p.evaluate(()=>[...document.querySelectorAll('button,a')].every(e=>!e.offsetParent||e.offsetHeight>=44&&e.offsetWidth>=44)));
for(let i=0;i<3;i++){await right(p);await next(p)}ok('works without storage',await p.locator('.win').count()===1);
ok('no script errors',!errs.length);if(errs.length)console.log(errs);
await br.close();console.log(bad?bad+' failed':'all passed');process.exit(bad?1:0)})().catch(e=>{console.error(e);process.exit(1)});
