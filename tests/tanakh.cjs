/* The subject choice and the Bible page. Needs tests/server.js on 8787, and the site on 8080 with window.API set to http://localhost:8787/api. Pictures go to $SHOTS. */
const{chromium,devices}=require('playwright');const A='http://localhost:8787/api',S='http://localhost:8080/';
let bad=0;const ok=(n,c)=>{console.log(c?'ok  ':'FAIL',n);if(!c)bad++};
const post=(p,b,t)=>fetch(A+p,{method:'POST',headers:{...(t&&{Authorization:'Bearer '+t})},body:JSON.stringify(b)}).then(r=>r.json());
(async()=>{
const br=await chromium.launch(),errs=[],open=async o=>{const c=await br.newContext({...devices['iPhone 13'],...o}),p=await c.newPage();p.setDefaultTimeout(12e3);p.on('pageerror',e=>errs.push(e.message));return p};
const shot=(p,n,o={})=>process.env.SHOTS?p.screenshot({path:`${process.env.SHOTS}/${n}.png`,...o}):0;
const boss=(await post('/login',{phone:'0501112222',pin:'6543'})).token;
await post('/families',{name:'תלמיד',phone:'0520000009',pin:'2468',courses:['ratio'],parentPhone:'0500000009',parentPin:'5151'},boss);
// choosing
const P=await open();await P.goto(S);await P.fill('[name=phone]','0520000009');await P.fill('[name=pin]','2468');await P.click('#login button');await P.waitForSelector('#subjects');
ok('all subjects offered',(await P.$$eval('#subjects button',b=>b.map(x=>x.textContent).join()))==='מתמטיקה,תנ״ך,מדעים');await shot(P,'choose');
await P.click('[data-s=math]');await P.click('#go');ok('math opens',!(await P.$('#subjects'))&&(await P.textContent('#go'))==='המשך');
await P.reload();await P.waitForTimeout(500);ok('not asked again while open',!(await P.$('#subjects')));await shot(P,'math');
await P.click('#subject');await P.waitForSelector('#subjects');await P.click('[data-s=tanakh]');await P.waitForURL('**/tanakh.html');
await P.click('#home');await P.waitForSelector('#subjects');ok('arrow leads back to the choice',true);
await P.route('**/old',r=>r.fulfill({contentType:'text/html',body:'<iframe src="/" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>'}));await P.goto(S+'old');const F=P.frameLocator('iframe'); // the old address, as on Home Screens
await F.locator('[data-s=tanakh]').click();await F.locator('#home').click();await F.locator('#subjects').waitFor();ok('and inside the frame of the old address',true);
// the stations
const K=8,q=k=>`#q${k} `,right=(p,k)=>p.click(q(k)+'.opt[data-k="0"]'),next=(p,k)=>p.click(q(k)+'.go:last-child');
const finish=async(p,k)=>{for(let n=0;!await p.$(q(k)+'.win')&&n<9;n++){await right(p,k);await next(p,k)}};
await Promise.all(['light','dark'].map(async colorScheme=>{const p=await open({colorScheme});await p.goto(S+'tanakh.html');await p.waitForTimeout(300);await shot(p,colorScheme+'-top');
  for(let k=1;k<=K;k++){const was=await p.textContent(q(k)+'h3');await p.click(q(k)+'.opt:not([data-k="0"])');
    ok(`${colorScheme} ${k}: a mistake shows the card`,await p.locator(q(k)+'.card').count()===1);await next(p,k);ok(`${colorScheme} ${k}: asks differently`,await p.textContent(q(k)+'h3')!==was);
    let back=false;for(let n=0;!await p.$(q(k)+'.win')&&n<9;n++){back||=(await p.textContent(q(k)+'.step')).includes('חזרה');await right(p,k);await next(p,k)}
    ok(`${colorScheme} ${k}: lit`,await p.locator('#lamps .lit').count()===k);ok(`${colorScheme} ${k}: review from station 3 on`,back===(k>2))}
  for(const x of await p.$$('.cards>.card>button'))await x.click();await p.locator('#s6 .plan [data-p=dvir]').click({position:{x:25,y:10}});ok('plan answers',(await p.textContent('#s6 .told')).includes('קודש הקודשים'));
  await p.locator('#s8 .plan [data-p=sea]').click();ok('sea',(await p.textContent('#s8 .told')).includes('12'));await p.locator('#s8 .planbox').scrollIntoViewIfNeeded();await shot(p,colorScheme+'-plan');
  await p.reload();ok('progress kept',await p.locator('.win').count()===K);
  // the exam: miss the first of each kind, then only those again
  await p.click('#qexam .go');ok('whole answers shown',(await p.$$eval('#qexam .opt',o=>o.map(x=>x.textContent).sort().join()))===['ה׳ לשלמה','שלמה לחירם','דוד לשלמה'].sort().join());let miss=0;const seen=new Set();
  const answer=async wrong=>{if(await p.$('#qexam textarea')){await p.fill('#qexam textarea','בדיקה');await p.click('#qexam .go');await p.click(`#qexam [data-g="${wrong?'':1}"]`);return}
    if(await p.$('#qexam .undo')){const n=await p.locator('#qexam .opt').count(),o=[...Array(n).keys()];if(wrong)o.reverse();for(const i of o)await p.click(`#qexam .opt[data-k="${i}"]`)}
    else await p.click(`#qexam .opt[data-k="${wrong?1:0}"]`);
    ok('explained',(await p.textContent('#qexam .say')).length>20);if(wrong)await shot(p,colorScheme+'-exam');await p.click('#qexam .go:last-child')};
  for(let i=0;i<18;i++){const t=(await p.textContent('#qexam .step')).replace(/^.*?\. /,''),w=!seen.has(t);seen.add(t);if(w)miss++;await answer(w)}
  ok('score',(await p.textContent('#qexam h3'))===`${18-miss} מתוך 18 נכון`);ok('stations to review',await p.locator('#qexam .review a').count()>0);await shot(p,colorScheme+'-result');
  await p.click('#qexam .go:not(.quiet)');ok('only the missed ones',(await p.textContent('#qexam .step')).includes('מתוך '+miss));for(let i=0;i<miss;i++)await answer(false);
  ok('all right in the end',(await p.textContent('#qexam h3'))==='18 מתוך 18 נכון')}));
const p=await open({viewport:{width:360,height:640},reducedMotion:'reduce'});await p.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new Error('blocked')}}));await p.goto(S+'tanakh.html');
ok('fits 360',await p.evaluate(()=>document.documentElement.scrollWidth<=360));ok('large targets',await p.evaluate(()=>[...document.querySelectorAll('button,a')].every(e=>!e.offsetParent||e.offsetHeight>=44&&e.offsetWidth>=44)));
await finish(p,1);ok('works without storage',await p.locator('.win').count()===1);
const r=await open();await r.goto(S+'tanakh.html');ok('recap on one screen',await r.evaluate(()=>document.querySelector('#recap .track').offsetHeight<=innerHeight-60));
const missing=await r.evaluate(async()=>{const m=[];await Promise.all(voiceLines().map(async l=>{if(!(await fetch('audio/'+l.id+'.mp3',{method:'HEAD'})).ok)m.push(l.text)}));return m});ok('every line is recorded',!missing.length);if(missing.length)console.log(missing);
ok('no script errors',!errs.length);if(errs.length)console.log(errs);
await br.close();console.log(bad?bad+' failed':'all passed');process.exit(bad?1:0)})().catch(e=>{console.error(e);process.exit(1)});
