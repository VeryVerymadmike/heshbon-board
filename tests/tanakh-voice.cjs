/* The Bible page's voice: reading along, waiting at questions, moving by scroll. Needs only the site on 8080. Pictures go to $SHOTS. */
const{chromium,devices}=require('playwright');const S='http://localhost:8080/';
let bad=0;const ok=(n,c)=>{console.log(c?'ok  ':'FAIL',n);if(!c)bad++};
(async()=>{
const br=await chromium.launch(),errs=[],open=async o=>{const c=await br.newContext({...devices['iPhone 13'],...o}),p=await c.newPage();p.setDefaultTimeout(12e3);p.on('pageerror',e=>errs.push(e.message));return p};
const shot=(p,n,o={})=>process.env.SHOTS?p.screenshot({path:`${process.env.SHOTS}/${n}.png`,...o}):0;
const q=k=>`#q${k} `,right=(p,k)=>p.click(q(k)+'.opt[data-k="0"]');
// the voice: clips are replaced by 80 ms of silence, and their order is noted
const v=await open();await v.addInitScript(()=>{window.said=[];const P=HTMLMediaElement.prototype;let t;P.play=function(){clearTimeout(t);said.push(this.src.slice(-12,-4));this.going=true;t=setTimeout(()=>{this.going=false;this.onended?.()},window.slow||80);return Promise.resolve()};P.pause=function(){clearTimeout(t);this.going=false};Object.defineProperty(P,'paused',{get(){return!this.going}})});
await v.goto(S+'tanakh.html');const texts=()=>v.evaluate(()=>{const m=Object.fromEntries(voiceLines().map(l=>[l.id,l.text]));return said.map(i=>m[i])});
await v.click('[data-part="1-story"]');await v.waitForFunction(()=>document.querySelector('#q1 .opt.now')||said.length>18,null,{timeout:20000});await v.waitForTimeout(900);
let t=await texts();ok('reads story, cards, question, options',t[0].startsWith('שלמה רק התחיל')&&t.includes('שלמה ביקש לב שומע: חכמה ותבונה, כדי לשפוט את העם בצדק ולהבחין בין טוב לרע.')&&t.at(-4)==='מה שלמה ביקש בחלום?');
ok('question is in view',await v.evaluate(()=>{const b=document.querySelector('#q1').getBoundingClientRect();return b.top>=0&&b.bottom<=innerHeight+1}));
const n=t.length;await v.waitForTimeout(700);ok('waits for the answer',(await texts()).length===n);
await right(v,1);await v.waitForFunction(()=>document.querySelector('#q1 .step')?.textContent.includes('שאלה 2'));ok('goes on after the answer',(await texts())[n]==='נכון!');
await v.waitForTimeout(700);await v.click(q(1)+'.opt:not([data-k="0"])');await v.waitForFunction(()=>document.querySelector('#q1 .opt:enabled')&&document.querySelector('#q1 .step').textContent.includes('שאלה 2'));ok('asks again after a mistake',(await texts()).includes('עוד לא.'));
for(let i=0;i<2;i++){await v.waitForSelector(q(1)+'.opt:enabled');await right(v,1);await v.waitForFunction(i=>document.querySelector('#q1 .win')||document.querySelector('#q1 .step').textContent.includes('שאלה '+(i+3)),i)}
await v.waitForFunction(()=>!document.body.classList.contains('playing'));ok('stops at the end of the station',(await texts()).at(-1)==='התחנה מוארת!');
await v.waitForTimeout(900);await v.click(q(1)+'.go');await v.waitForFunction(()=>document.querySelector('#where').textContent==='משפט שלמה');ok('next station plays',await v.evaluate(()=>document.body.classList.contains('playing')));
// scrolling by hand moves the reading place
await v.evaluate(()=>window.slow=3000);await v.waitForTimeout(900);await v.click('#bar-play');await v.click('[data-part="2-learn"]');await v.waitForTimeout(900);
const now=()=>v.evaluate(()=>document.querySelector('.now')?.textContent.trim());const a=await now();
await v.mouse.move(150,400);await v.mouse.wheel(0,-260);await v.waitForTimeout(1300);const b=await now();ok('scroll up repeats',b!==a&&await v.evaluate(()=>!!document.querySelector('#s2 .story .now')));
await v.mouse.wheel(0,3);await v.waitForTimeout(700);ok('a tiny scroll keeps the place',await now()===b);
await v.mouse.wheel(0,700);await v.waitForTimeout(1300);const c=await now();ok('scroll down skips ahead',c!==b&&!await v.evaluate(()=>!!document.querySelector('#s2 .story .now')));await shot(v,'voice');
await v.click('#bar-play');ok('stop',!await v.evaluate(()=>document.body.classList.contains('playing')));
// the exam read aloud, to the end
await v.evaluate(()=>{window.slow=20});await v.click('#qexam .go');await v.waitForFunction(()=>document.body.classList.contains('playing'));
for(let i=1;i<=18;i++){await v.waitForFunction(i=>document.querySelector('#qexam .step')?.textContent.startsWith('שאלה '+i+' '),i);
  if(await v.$('#qexam textarea')){await v.click('#qexam .go');await v.click('#qexam [data-g="1"]')}else for(const o of (await v.$('#qexam .undo'))?[...Array(await v.locator('#qexam .opt').count()).keys()]:[0])await v.click(`#qexam .opt[data-k="${o}"]`)}
await v.waitForFunction(()=>!document.body.classList.contains('playing'));ok('exam plays to the end',(await v.textContent('#qexam h3'))==='18 מתוך 18 נכון'&&(await texts()).at(-1)==='סיימתם את המבחן.');
ok('no script errors',!errs.length);if(errs.length)console.log(errs);
await br.close();console.log(bad?bad+' failed':'all passed');process.exit(bad?1:0)})().catch(e=>{console.error(e);process.exit(1)});
