/* The Bible exam on the parent page, and the lessons opened by a parent. Set up as for tests/tanakh.cjs. */
const{chromium,devices}=require('playwright');const A='http://localhost:8787/api',S='http://localhost:8080/';
let bad=0;const ok=(n,c,x)=>{console.log(c?'ok  ':'FAIL',n,c?'':x??'');if(!c)bad++};
const call=(p,b,t)=>fetch(A+p,{method:b?'POST':'GET',headers:{...(t&&{Authorization:'Bearer '+t})},body:b&&JSON.stringify(b)}).then(async r=>({s:r.status,b:await r.json()}));
const login=async(phone,pin)=>(await call('/login',{phone,pin})).b.token;
(async()=>{
const br=await chromium.launch(),errs=[],open=async o=>{const c=await br.newContext({...devices['iPhone 13'],...o}),p=await c.newPage();p.setDefaultTimeout(12e3);p.on('pageerror',e=>errs.push(e.message));return p};
const shot=(p,n)=>process.env.SHOTS?p.screenshot({path:`${process.env.SHOTS}/${n}.png`,fullPage:true}):0;
const boss=await login('0501112222','6543'),child={phone:'0520000009',pin:'2468'};
await call('/families',{name:'תלמיד',...child,courses:['ratio'],parentPhone:'0500000009',parentPin:'5151'},boss);
await call('/families',{name:'אחרת',phone:'0520000008',pin:'2468',courses:[],parentPhone:'0500000008',parentPin:'5151'},boss);
const mum=await login('0500000009','5151'),results=async()=>(await call('/report',null,mum)).b.students[0].results,bible=async()=>(await results()).filter(r=>r.course==='tanakh');
const row={id:'x',topic:'מבחן מסכם',q:0,wrong:0,shown:false,round:1,tries:[],at:1};
ok('no lessons, no Bible',(await call('/progress',{course:'tanakh',done:[],results:[row]},await login('0520000008','2468'))).b.error==='no_course');
// one maths answer, which must stay as it is
await call('/progress',{course:'ratio',done:[],results:[{...row,id:'m',topic:'מה זה יחס',tries:['3']}]},await login(child.phone,child.pin));
const maths=JSON.stringify((await results()).filter(r=>r.course==='ratio'));
const P=await open();await P.goto(S+'parent.html');await P.fill('[name=phone]','0500000009');await P.fill('[name=pin]','5151');await P.click('form button');await P.waitForSelector('section');
const line=async i=>(await P.locator('.exam',{hasText:'תנ״ך'}).locator('.topic').nth(i).locator('.top2').textContent());
ok('empty before the exam',(await line(0))==='תנ״ך, מבחן מסכם0 מתוך 18',await line(0));
// the student
const K=await open();await K.goto(S);await K.fill('[name=phone]',child.phone);await K.fill('[name=pin]',child.pin);await K.click('#login button');await K.click('[data-s=tanakh]');await K.waitForURL('**/tanakh.html');
const answer=async(p,wrong)=>{const X='#qexam ';if(await p.$(X+'textarea')){await p.fill(X+'textarea','תשובה <b>שלי</b>');await p.click(X+'.go');await p.click(X+`[data-g="${wrong?'':1}"]`);return}
  if(await p.$(X+'.undo')){const o=[...Array(await p.locator(X+'.opt').count()).keys()];if(wrong)o.reverse();for(const i of o)await p.click(X+`.opt[data-k="${i}"]`)}
  else await p.click(X+`.opt[data-k="${wrong?1:0}"]`);await p.click(X+'.go:last-child')};
const until=async f=>{for(let i=0;i<40;i++){if(await f())return true;await new Promise(r=>setTimeout(r,150))}return false};
await K.click('#qexam .go');const WRONG=[0,6,11];
for(let i=0;i<5;i++)await answer(K,WRONG.includes(i));ok('each answer is sent',await until(async()=>(await bible()).length===5));
await P.reload();await P.waitForSelector('section');ok('unfinished: no grade',/5 מתוך 18$/.test(await line(0)),await line(0));
await K.context().setOffline(true);for(let i=5;i<18;i++)await answer(K,WRONG.includes(i));
ok('waits without a network',(await bible()).length===5&&await K.evaluate(()=>JSON.parse(localStorage.getItem('tanakh-queue:'+JSON.parse(localStorage.getItem('board-user')))).length)===13);
await K.context().setOffline(false);ok('sent later, once each',await until(async()=>(await bible()).length===18)&&new Set((await bible()).map(r=>r.q)).size===18);
await P.reload();await P.waitForSelector('section');ok('grade',/ציון 83$/.test(await line(0)),await line(0));
await K.click('#qexam .go:not(.quiet)');await answer(K,false);await answer(K,true);await answer(K,false);ok('mistakes gone over',await until(async()=>(await bible()).length===21));
await P.reload();await P.waitForSelector('section');const T=P.locator('.exam',{hasText:'תנ״ך'}).locator('.topic').first();
ok('grade stays, colours change',/ציון 83$/.test(await line(0))&&(await T.locator('.count').textContent())==='נכון מיד: 15נכון אחרי טעות: 2לא נכון: 1',await T.textContent());
await T.locator('summary').click();const li=T.locator('li');await li.first().waitFor();ok('all questions listed',await li.count()===18);
ok('answers in order',(await li.nth(0).locator('.ans').first().textContent()).endsWith('שלמה לחירםה׳ לשלמה'),await li.nth(0).textContent());
ok('typed answer as text',(await li.nth(6).textContent()).includes('תשובה <b>שלי</b>')&&(await li.nth(6).textContent()).includes('לפי הסימון'));
ok('order question',(await li.nth(11).textContent()).includes('דביר, היכל, אולם'));await shot(P,'parent-bible');
ok('fits the phone',await P.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
// again: a new line on top
await K.click('#qexam .quiet');for(let i=0;i<18;i++)await answer(K,false);await until(async()=>(await bible()).length===39);
await P.reload();await P.waitForSelector('section');ok('second time on top',/ציון 100$/.test(await line(0))&&/קודם.*ציון 83$/.test(await line(1)),await line(0)+await line(1));
ok('maths untouched',JSON.stringify((await results()).filter(r=>r.course==='ratio'))===maths);
// a parent looks at the lessons
await P.click('.look a:text-is("תנ״ך")');await P.waitForURL('**/tanakh.html?parent');ok('starts clean',await P.locator('#lamps .lit').count()===0);
await P.click('#qexam .go');await answer(P,true);await answer(P,false);await P.waitForTimeout(800);ok('nothing sent',(await bible()).length===39&&!await P.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith('tanakh-queue'))));
await P.reload();ok('starts clean each time',(await P.textContent('#qexam h3'))==='18 שאלות');await P.click('#home');await P.waitForURL('**/parent.html');ok('arrow leads back',true);
const calls=[];P.on('request',r=>r.url().startsWith(A)&&calls.push(r.url()));const keys=()=>P.evaluate(()=>JSON.stringify(localStorage)),had=await keys();
await P.click('.look a:text-is("מתמטיקה")');await P.waitForURL('**/?parent');calls.length=0;ok('maths opens without sign-in',!await P.$('#login')&&!await P.$('#subjects'));await shot(P,'sample-maths');
await P.selectOption('#topic','0');await P.click('#go');await P.click('#go');await P.fill('#boxes input','5');await P.click('#go');await P.fill('#boxes input','3');await P.click('#go');await P.waitForTimeout(3500);
ok('maths works, nothing kept or sent',(await P.textContent('#zone')).length>10&&!calls.length&&await keys()===had,calls+await keys());
await P.click('#subject');await P.waitForURL('**/parent.html');ok('house leads back',true);
// a parent on the child's own phone
await K.goto(S+'tanakh.html?parent');ok('child\'s place is not shown',await K.locator('#qexam .win').count()===0);await K.click('#qexam .go');await answer(K,true);
await K.goto(S+'tanakh.html');ok('or changed',(await K.textContent('#qexam h3'))==='18 מתוך 18 נכון');await K.waitForTimeout(500);ok('still nothing sent',(await bible()).length===39);
// an exam taken before answers were sent
await K.evaluate(()=>{const k='tanakh:'+JSON.parse(localStorage.getItem('board-user')),d=JSON.parse(localStorage.getItem(k));delete d.exam.round;d.exam.miss=['a2'];localStorage.setItem(k,JSON.stringify(d))});
await K.reload();ok('an earlier exam is added',await until(async()=>(await bible()).length===57));await K.reload();await K.waitForTimeout(500);ok('once',(await bible()).length===57);
const N=await open();await N.goto(S+'parent.html');await N.fill('[name=phone]','0500000008');await N.fill('[name=pin]','5151');await N.click('form button');await N.waitForSelector('section');ok('no lessons: no link',!(await N.textContent('main')).includes('תנ״ך'));
ok('no script errors',!errs.length,errs);
await br.close();console.log(bad?bad+' failed':'all passed');process.exit(bad?1:0)})().catch(e=>{console.error(e);process.exit(1)});
