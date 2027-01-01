/* The test: one answer each, a grade, the answers on the parent page, a restart. Needs the same servers as e2e.cjs, freshly started. Pictures go to $SHOTS. */
const{chromium,devices}=require('playwright');const A='http://localhost:8787/api',S='http://localhost:8080/',T='תרגול מסכם';
let bad=0;const ok=(n,c,x='')=>{console.log(c?'ok  ':'FAIL',n,c?'':x);if(!c)bad++};
const req=async(p,t,b)=>{const r=await fetch(A+p,{method:b?'POST':'GET',headers:{...(t&&{Authorization:'Bearer '+t})},body:b&&JSON.stringify(b)});return{s:r.status,b:await r.json()}};
const login=async(phone,pin)=>(await req('/login','',{phone,pin})).b.token;
(async()=>{
const br=await chromium.launch(),errs=[],ctx=async()=>{const c=await br.newContext({...devices['iPhone 13'],reducedMotion:'reduce'}),p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));await p.addInitScript(()=>sessionStorage.setItem('subject','math'));await p.route('**/*.mp3',r=>r.abort());return p};
const shot=(p,n,o={})=>process.env.SHOTS?p.screenshot({path:process.env.SHOTS+'/'+n+'.png',...o}):0;
const boss=await login('0501112222','6543');
for(const[n,i]of[['נועה',1],['יואב',2]])await req('/families',boss,{name:n,phone:'052000000'+i,pin:'2468',courses:['ratio'],parentPhone:'050000000'+i,parentPin:'5151'});
const dad=await login('0500000001','5151'),other=await login('0500000002','5151'),report=async()=>(await req('/report',boss)).b.students.find(s=>s.name==='נועה'),id=(await report()).id;
const signIn=async()=>{const p=await ctx();await p.goto(S);await p.fill('[name=phone]','0520000001');await p.fill('[name=pin]','2468');await p.click('#login button');await p.waitForFunction(()=>!document.querySelector('#login')&&localStorage.getItem('board-token'));await p.waitForTimeout(300);return p};
const K=await signIn(),sent=()=>K.waitForFunction(()=>!localStorage.getItem('board-queue'),null,{timeout:9000}),go=()=>K.click('#go'),label=()=>K.textContent('#go');
const topics=await K.$$eval('#topic option',o=>o.map(x=>x.textContent)),TI=String(topics.findIndex(t=>t.includes(T)));
// an ordinary lesson keeps the hints and second tries, and saves every answer
await go();await go();await go();await K.fill('#boxes input','5');await go();ok('lesson has a second try',await label()==='סיימתי'&&await K.textContent('#more')==='רמז'&&await K.isVisible('#more'));
await K.reload();await K.waitForTimeout(300);await go();await K.fill('#boxes input','3');await go();await sent();
ok('answers saved, across a reload',JSON.stringify((await report()).results[0].tries)==='["5","3"]');
// a circled choice
await K.selectOption('#topic',{label:'חלק לחלק או חלק לשלם'});await go();await go();await K.waitForTimeout(300);
const tap=async v=>{const b=await K.locator(`[data-v="${v}"]`).boundingBox();await K.mouse.click(b.x+b.width/2,b.y+b.height/2)};
await tap('חלק לחלק');await go();await K.waitForTimeout(200);await tap('חלק לשלם');await go();await sent();
ok('circled choices saved',JSON.stringify((await report()).results[1].tries)==='["חלק לחלק","חלק לשלם"]',JSON.stringify((await report()).results[1]));
ok('nothing to restart yet',(await req('/restart',boss,{id,course:'ratio',topic:T})).b.error==='waiting');
// the test
const answer=async(right)=>{const w=await K.evaluate(async r=>{const L=window.LESSONS.flatMap(c=>c.ideas).find(i=>i.test),t=window.testOf(L,Account.test().round),m=Account.test().marks,k=JSON.parse(localStorage.getItem('board-state')).q,a=t.asks[k];return r?(a.n?a.n.map(String):[a.ok[0]]):(a.n?a.n.map(()=>'1'):['99'])},right);const b=K.locator('#boxes input');if(await b.count()!==w.length)throw new Error('boxes '+w);for(let i=0;i<w.length;i++)await b.nth(i).fill(w[i]);await go();await K.waitForTimeout(60)};
await K.selectOption('#topic',TI);ok('rules first',(await K.textContent('#zone')).includes('תשובה אחת')&&await label()==='מתחילים');await K.waitForTimeout(6500);await shot(K,'rules');await go();
ok('no hint button',!(await K.isVisible('#more'))&&(await K.textContent('#zone')).includes('שאלה 1 מתוך 13'));
await answer(false);ok('only wrong, then the next',(await K.textContent('#reply')).trim()==='לא נכון'&&(await K.textContent('#say'))==='לא נכון.'&&await label()==='השאלה הבאה'&&await K.evaluate(()=>document.querySelector('#ans').inert));await shot(K,'wrong');await go();
await answer(true);ok('right',(await K.textContent('#reply')).trim()==='נכון');await go();
await K.fill('#boxes input >> nth=0','7');await K.reload();await K.waitForTimeout(500);ok('resumes',(await K.textContent('#zone')).includes('ממשיכים: '+T+', תרגיל 3'),await K.textContent('#zone'));await go();
ok('at the same question, answer kept',(await K.textContent('#zone')).includes('שאלה 3 מתוך 13')&&await K.inputValue('#boxes input >> nth=0')==='7');
await K.selectOption('#topic','0');await K.selectOption('#topic',TI);ok('cannot go back to an answered question',(await K.textContent('#zone')).includes('שאלה 3 מתוך 13'));
for(let i=2;i<13;i++){await answer(i>4);if(i<12)await go()}
ok('to the grade',await label()==='לציון');await go();const z=await K.textContent('#zone');ok('grade 69 with the count',z.includes('69')&&z.includes('9 נכון · 4 לא נכון'),z);ok('no keypad with the grade',!(await K.isVisible('#keys')));await K.waitForTimeout(1500);await shot(K,'grade');
// the bonus: skip, right, wrong, and back later
ok('bonus offered',await label()==='שאלות בונוס'&&z.includes('טעות לא מורידה')&&await K.textContent('#more')==='סיום');await go();ok('first bonus',(await K.textContent('#zone')).includes('בונוס 1 מתוך 5')&&await K.textContent('#more')==='דילוג');await shot(K,'bonus');
await K.click('#more');await answer(true);ok('to the next bonus',await label()==='הבונוס הבא');await go();await answer(false);await go();await K.fill('#boxes input >> nth=0','6');await K.reload();await K.waitForTimeout(500);await go();
ok('bonus resumes',(await K.textContent('#zone')).includes('בונוס 4 מתוך 5')&&await K.inputValue('#boxes input >> nth=0')==='6');await K.click('#more');await K.click('#more');
const z2=await K.textContent('#zone');ok('4 points added, nothing taken',z2.includes('73')&&z2.includes('69+4 עם הבונוס')&&await label()==='שאלות בונוס',z2);await K.waitForTimeout(9000);await shot(K,'grade2');
await K.click('#more');ok('can finish without the rest',(await K.textContent('#zone')).includes('לוח חופשי'));
await sent();await K.reload();await K.waitForTimeout(400);await K.selectOption('#topic',TI);ok('grade again, not the test',(await K.textContent('#zone')).includes('73'));
const K2=await signIn();await K2.selectOption('#topic',TI);ok('grade on another phone',(await K2.textContent('#zone')).includes('73'),await K2.textContent('#zone'));
let R=(await report()).results.filter(r=>r.topic===T&&r.q<13);ok('one answer each on the server',R.length===13&&R.every(r=>r.tries.length===1&&r.round===0)&&R.filter(r=>r.shown).length===4);
// parent page
const P=await ctx();await P.goto(S+'parent.html');await P.fill('[name=phone]','0500000001');await P.fill('[name=pin]','5151');await P.click('form button');await P.waitForSelector('.exam');
const X=P.locator('.exam').first();let t=await X.textContent();ok('parent sees grade, counts and bonus',t.includes('ציון 73')&&t.includes('(69+4)')&&t.includes('בונוס: 1')&&t.includes('נכון: 9')&&t.includes('לא נכון: 4'),t);
await shot(P,'parent');
ok('lesson counts in words',(await P.locator('.topic').nth(3).textContent()).includes('נכון אחרי טעות: 1'));
await X.locator('summary').first().click();await X.locator('li').first().waitFor();ok('13 questions and the 2 bonus ones answered',await X.locator('li').count()===15&&(await X.locator('li').nth(13).textContent()).includes('בונוס 2'));
const q1=await X.locator('li').first().textContent();ok('answer and the right one',q1.includes('התשובה:1 , 1')&&q1.includes('9 , 3')&&q1.includes('הדרך:'),q1);await shot(P,'questions',{fullPage:true});
await P.locator('details.topic:not(.exam *)').first().locator('summary').click();ok('both answers of a lesson',(await P.locator('details.topic:not(.exam *) li').first().textContent()).includes('לפי הסדר:53'));
// restart: rules, then the button
ok('another family cannot',(await req('/restart',other,{id,course:'ratio',topic:T})).s===404);ok('a student cannot',(await req('/restart',await K.evaluate(()=>JSON.parse(localStorage.getItem('board-token'))),{id,course:'ratio',topic:T})).s===403);
await X.locator('text=מבחן מחדש').click();await shot(P,'confirm');await P.click('text=להתחיל מחדש');await P.waitForSelector('text=המבחן החדש מוכן');t=await X.textContent();ok('earlier test kept',t.includes('מבחן קודם')&&t.includes('ציון 73')&&t.includes('0 מתוך 13'),t);
ok('second press waits',(await req('/restart',dad,{id,course:'ratio',topic:T})).s===409);
// an exercise is not interrupted; the new test opens after it
const hide=v=>K.evaluate(v=>{Object.defineProperty(document,'visibilityState',{value:v,configurable:true});document.dispatchEvent(new Event('visibilitychange',{bubbles:true}))},v);
await K.selectOption('#topic','1');await go();await go();await K.fill('#boxes input >> nth=0','8');await hide('hidden');await hide('visible');await K.waitForTimeout(800);
ok('not interrupted',await K.inputValue('#boxes input >> nth=0')==='8');
const lit=await K.evaluate(()=>window.LESSONS.flatMap(c=>c.ideas)[1].asks[0].ok[0]);await K.fill('#boxes input',lit);await go();await K.waitForTimeout(100);await go();await K.waitForLoadState('load');await K.waitForTimeout(700);
ok('new test next',(await K.textContent('#zone')).includes('מבחן: '+T)&&!(await K.textContent('#topic')).includes('✓ '+T),await K.textContent('#zone'));await go();ok('rules again',await label()==='מתחילים');await go();
const s1=await K.evaluate(()=>[document.querySelector('#zone').textContent,window.testOf(window.LESSONS.flatMap(c=>c.ideas).find(i=>i.test),1).asks[0].q[0][0]]);ok('other order and numbers',s1[0].includes(s1[1].replace(/[{}]/g,'').slice(0,8)),s1.join(' // '));
await answer(true);await go();
// the second phone, opened later, joins the new test where it is
await sent();await K.waitForTimeout(2800);await K2.reload();await K2.waitForTimeout(1500);await K2.selectOption('#topic',TI);ok('second phone joins',(await K2.textContent('#zone')).includes('שאלה 2 מתוך 13'),await K2.textContent('#zone'));
for(let i=1;i<13;i++){await answer(true);if(i<12)await go()}await go();ok('grade 100',(await K.textContent('#zone')).includes('100'));await sent();
await P.reload();await P.waitForSelector('.exam');t=await P.textContent('.exam');ok('both grades',t.includes('ציון 100')&&t.includes('ציון 73'),t);await shot(P,'two');
ok('round 2 opens',(await req('/restart',dad,{id,course:'ratio',topic:T})).b.round===2);
// a phone that missed the restart cannot tick the new test
const kt=await K.evaluate(()=>JSON.parse(localStorage.getItem('board-token')));await req('/progress',kt,{course:'ratio',done:[T],results:[]});await req('/progress',kt,{course:'ratio',done:[T],results:[],test:{topic:T,round:1}});ok('old tick refused',!(await report()).done.some(d=>d.topic===T));
// a test from before the questions changed keeps its own
await req('/progress',await login('0520000002','2468'),{course:'ratio',done:[],results:[...Array(13).keys()].map(q=>({id:'o'+q,topic:T,q,wrong:q===3?1:0,shown:q===3,at:1798306000000}))});
const O=await ctx();await O.goto(S+'parent.html');await O.fill('[name=phone]','0500000002');await O.fill('[name=pin]','5151');await O.click('form button');await O.waitForSelector('.exam');await O.locator('.exam summary').first().click();await O.locator('.exam li').first().waitFor();
const q4=await O.locator('.exam li').nth(3).textContent();ok('old test shows its old questions',q4.includes('משולש')&&q4.includes('התשובה לא נשמרה')&&(await O.textContent('.exam')).includes('ציון 92'),q4);
const Y=await ctx();await Y.goto(S);await Y.fill('[name=phone]','0520000002');await Y.fill('[name=pin]','2468');await Y.click('#login button');await Y.waitForFunction(()=>!document.querySelector('#login')&&localStorage.getItem('board-token'));await Y.waitForTimeout(500);await Y.selectOption('#topic',TI);ok('old test has no bonus',(await Y.textContent('#zone')).includes('92')&&!(await Y.textContent('#zone')).includes('בונוס')&&await Y.textContent('#go')==='לוח חופשי',await Y.textContent('#zone'));
ok('bad answers refused',(await req('/progress',kt,{course:'ratio',done:[],results:[{id:'z',topic:T,q:0,wrong:0,at:1,tries:[5]}]})).s===400);
ok('no page errors',!errs.length,errs.join());
await br.close();console.log(bad?bad+' failed':'all passed');process.exit(bad?1:0)})().catch(e=>{console.error(e);process.exit(1)});
