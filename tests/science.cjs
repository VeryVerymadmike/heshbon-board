/* The science cards: from the subject choice, every step of every card, a parent's sample. Set up as for tests/tanakh.cjs. */
const{chromium,devices}=require('playwright');const A='http://localhost:8787/api',S='http://localhost:8080/';
let bad=0;const ok=(n,c,x)=>{console.log(c?'ok  ':'FAIL',n,c?'':x??'');if(!c)bad++};
const post=(p,b,t)=>fetch(A+p,{method:'POST',headers:{...(t&&{Authorization:'Bearer '+t})},body:JSON.stringify(b)}).then(r=>r.json());
(async()=>{
const br=await chromium.launch(),errs=[],open=async o=>{const c=await br.newContext({...devices['iPhone 13'],...o}),p=await c.newPage();p.setDefaultTimeout(12e3);p.on('pageerror',e=>errs.push(e.message));return p};
const boss=(await post('/login',{phone:'0501112222',pin:'6543'})).token;
await post('/families',{name:'תלמיד',phone:'0520000019',pin:'2468',courses:['ratio'],parentPhone:'0500000019',parentPin:'5151'},boss);
const P=await open();await P.goto(S);await P.fill('[name=phone]','0520000019');await P.fill('[name=pin]','2468');await P.click('#login button');await P.click('[data-s=science]');await P.waitForURL('**/science.html');
ok('six topics',await P.locator('#menu button').count()===6);
const card=P.locator('.card.now'),now=()=>P.textContent('#names [aria-current=true]');
await P.locator('#menu button').first().tap();await card.locator('.f').tap();ok('next stays in the card',(await now())==='איור חלקיקים'&&(await card.locator('.top span').textContent())==='שלב 2 מתוך 3');
await card.locator('.b').tap();ok('back too',(await card.locator('.top span').textContent())==='שלב 1 מתוך 3');
const d=await P.context().newCDPSession(P),touch=(type,x)=>d.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y:300}]:[]});
await touch('touchStart',80);for(let x=100;x<=330;x+=23){await touch('touchMove',x);await P.waitForTimeout(16)}await touch('touchEnd');await P.waitForTimeout(900);ok('a swipe changes the card',(await now())==='יסוד',await now());
// every step
const Q=await open({reducedMotion:'reduce',viewport:{width:360,height:600}});await Q.goto(S+'science.html?parent');
const r=await Q.evaluate(async()=>{const wait=()=>new Promise(r=>setTimeout(r)),out=[];let steps=0;
  for(let t=0;t<6;t++){document.querySelectorAll('#menu button')[t].click();for(const c of document.querySelectorAll('.card:not(.end)'))for(let i=0;i<30;i++){await wait();steps++;const o=c.querySelector('.see .ops button[data-o="0"]');if(o)o.click();const n=c.querySelector('.top h2').textContent;
    if(c.scrollHeight>c.clientHeight+1||c.querySelector('.pic').clientHeight<100)out.push([t,n,i,c.scrollHeight-c.clientHeight,c.querySelector('.pic').clientHeight]);if(!c.querySelector('.pic svg'))out.push([t,n,i,'no picture']);if(c.classList.contains('last'))break;c.querySelector('.f').click()}
    document.querySelector('#all').click()}
  return{out,steps,all:[...document.querySelectorAll('#menu span')].every(s=>/^(\d+) מתוך \1 /.test(s.textContent)),kept:Object.keys(localStorage)}});
ok(`all ${r.steps} steps fit a small phone`,!r.out.length,JSON.stringify(r.out));ok('all cards marked as learned',r.all);ok('a sample keeps nothing',!r.kept.length,r.kept);
await Q.click('#home');await Q.waitForURL('**/parent.html');ok('a parent goes back to the parent page',true);
await P.click('#home');await P.click('#home');await P.waitForSelector('#subjects');ok('the arrow leads to the subject choice',true);
// the exam: one answer each, a grade, the parent's page
const mum=(await post('/login',{phone:'0500000019',pin:'5151'})).token,sent=async()=>(await(await fetch(A+'/report',{headers:{Authorization:'Bearer '+mum}})).json()).students[0].results.filter(r=>r.course==='science');
const E=await open({viewport:{width:360,height:600},reducedMotion:'reduce'});await E.goto(S);await E.fill('[name=phone]','0520000019');await E.fill('[name=pin]','2468');await E.click('#login button');await E.click('[data-s=science]');await E.waitForURL('**/science.html');
await E.click('#menu button');while(!await E.locator('.card.now.last').count())await E.click('.card.now .f');await E.click('#home');const tick=()=>E.textContent('#menu button span');ok('a card is ticked',/^1 מתוך/.test(await tick()));
await E.click('#test');await E.click('.f');const tight=[];
for(let i=0;i<20;i++){const t=await E.evaluate(()=>{const c=document.querySelector('.card');return[c.scrollHeight-c.clientHeight,c.querySelector('.pic').clientHeight]});if(t[0]>1||t[1]<100)tight.push([await E.textContent('h3'),...t]);
  if(process.env.SHOTS)await E.screenshot({path:`${process.env.SHOTS}/q${String(i).padStart(2,'0')}.png`});
  if(i===7){await E.click('#home');ok('place shown outside',(await E.textContent('#test span'))==='שאלה 8 מתוך 20');await E.reload();await E.click('#test')}
  await E.click(`.ops button[data-o="${i<3?1:0}"]`);if(i===0){ok('only right or wrong',(await E.textContent('.why')).trim()==='לא נכון'&&!await E.locator('.ops .good').count());ok('one answer',await E.locator('.ops button:enabled').count()===0)}
  await E.click('.f')}
ok('questions fit a small phone',!tight.length,JSON.stringify(tight));ok('grade',(await E.textContent('.res b'))==='85');if(process.env.SHOTS)await E.screenshot({path:process.env.SHOTS+'/q20.png'});
await E.waitForTimeout(600);let got=await sent();ok('all answers reached the account',got.length===20&&got.filter(r=>r.wrong).length===3&&got.every(r=>r.tries.length===1),got.length);
await E.click('#home');ok('ticks are still there',/^1 מתוך/.test(await tick()));
await E.route('**/api/progress**',r=>r.abort());await E.click('#test');await E.click('.f');await E.click('.ops button');await E.waitForTimeout(200);ok('kept while offline',(await sent()).length===20);await E.unroute('**/api/progress**');await E.reload();await E.waitForTimeout(600);ok('sent later',(await sent()).length===21);
await Q.goto(S+'science.html?parent');await Q.click('#test');await Q.click('.f');await Q.click('.ops button');ok('a sample sends nothing',(await sent()).length===21&&await Q.evaluate(()=>localStorage.length)===0);
const M=await open();await M.goto(S+'parent.html');await M.fill('[name=phone]','0500000019');await M.fill('[name=pin]','5151');await M.click('form button');const old=M.locator('details.topic',{hasText:'מדעים, מבחן קודם'});await old.waitFor();ok('grade on the parent page',/ציון 85/.test(await old.textContent()));await old.locator('summary').click();
ok('every answer listed',await old.locator('li').count()===20);ok('the wrong ones with the right answer',await old.locator('li:has-text("התשובה הנכונה")').count()===3);if(process.env.SHOTS)await M.screenshot({path:process.env.SHOTS+'/parent.png'});
ok('no page errors',!errs.length,errs);await br.close();console.log(bad?bad+' failed':'all good');process.exit(bad?1:0)})()
