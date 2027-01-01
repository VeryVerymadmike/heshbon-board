/* The Bible page's voice: reading along, waiting at questions, tied to the scroll word by word. Needs only the site on 8080. Pictures go to $SHOTS. */
const{chromium,devices}=require('playwright');const S='http://localhost:8080/';
let bad=0;const ok=(n,c,x)=>{console.log(c?'ok  ':'FAIL',n,c?'':x??'');if(!c)bad++};
(async()=>{
const br=await chromium.launch({args:['--autoplay-policy=user-gesture-required']}),errs=[],open=async o=>{const c=await br.newContext({...devices['iPhone 13'],...o}),p=await c.newPage();p.setDefaultTimeout(12e3);p.on('pageerror',e=>errs.push(e.message+(e.stack||'').slice(0,400)));return p};
const shot=(p,n,o={})=>process.env.SHOTS?p.screenshot({path:`${process.env.SHOTS}/${n}.png`,...o}):0;
const q=k=>`#q${k} `,right=(p,k)=>p.click(q(k)+'.opt[data-k="0"]');
// the voice: a fake sound card that notes what is read; every clip lasts window.long seconds
const fake=()=>{window.said=[];window.long=.08;const T=()=>performance.now()/1000,F=window.fetch;window.fetch=(u,...a)=>/audio\//.test(u)?Promise.resolve({status:200,arrayBuffer:async()=>String(u).slice(-12,-4)}):F(u,...a);
  window.AudioContext=class{constructor(){this.state='running'}get currentTime(){return T()}resume(){return Promise.resolve()}close(){return Promise.resolve()}decodeAudioData(id,y){y({id,get duration(){return window.long}})}createBuffer(){return{}}
    createBufferSource(){return{connect(){},start(_,from){if(!this.buffer.id)return;said.push(this.buffer.id);this.t=setTimeout(()=>this.onended?.(),(window.long-from)*1000)},stop(){clearTimeout(this.t)}}}}};
const v=await open();await v.addInitScript(fake);
await v.goto(S+'tanakh.html');const texts=()=>v.evaluate(()=>{const m=Object.fromEntries(voiceLines().map(l=>[l.id,l.text]));return said.map(i=>m[i])});const waiting=(p,n)=>p.waitForFunction(n=>said.length>=n,n);
ok('no play in the header',!await v.$('#bar .play'));
await v.click('[data-part="1-story"]');await v.waitForFunction(()=>{const s=said.length;return window.last===s&&s>16||(window.last=s,false)},null,{polling:700,timeout:20000});
let t=await texts();ok('reads story, cards, question, options',t[0].startsWith('שלמה רק התחיל')&&t.includes('שלמה ביקש לב שומע: חכמה ותבונה, כדי לשפוט את העם בצדק ולהבחין בין טוב לרע.')&&t.at(-4)==='מה שלמה ביקש בחלום?');
await v.waitForTimeout(900);ok('question is in view',await v.evaluate(()=>{const b=document.querySelector('#q1').getBoundingClientRect();return b.top>=100&&b.bottom<=innerHeight+1}));
const n=t.length;ok('waits for the answer',(await texts()).length===n);
await right(v,1);await v.waitForFunction(()=>document.querySelector('#q1 .step')?.textContent.includes('שאלה 2'));ok('goes on after the answer',(await texts())[n]==='נכון!');
await v.waitForTimeout(900);await v.click(q(1)+'.opt:not([data-k="0"])');await v.waitForFunction(()=>document.querySelector('#q1 .opt:enabled')&&document.querySelector('#q1 .step').textContent.includes('שאלה 2'));ok('asks again after a mistake',(await texts()).includes('עוד לא.'));
for(let i=0;i<2;i++){await v.waitForSelector(q(1)+'.opt:enabled');await right(v,1);await v.waitForFunction(i=>document.querySelector('#q1 .win')||document.querySelector('#q1 .step').textContent.includes('שאלה '+(i+3)),i)}
await v.waitForFunction(()=>!document.body.classList.contains('playing'));ok('stops at the end of the station',(await texts()).at(-1)==='התחנה מוארת!');
await v.evaluate(()=>window.long=2);await v.click(q(1)+'.go');await v.waitForFunction(()=>document.querySelector('#where').textContent==='משפט שלמה');ok('next station plays',await v.evaluate(()=>document.body.classList.contains('playing')));
await v.locator('[data-part="2-story"]').click();ok('its button stops it',!await v.evaluate(()=>document.body.classList.contains('playing')));
// the exam read aloud, to the end
await v.evaluate(()=>{window.long=.02});await v.click('#qexam .go');await v.waitForFunction(()=>document.body.classList.contains('playing'));
for(let i=1;i<=18;i++){await v.waitForFunction(i=>document.querySelector('#qexam .step')?.textContent.startsWith('שאלה '+i+' '),i);
  if(await v.$('#qexam textarea')){await v.click('#qexam .go');await v.click('#qexam [data-g="1"]')}else for(const o of (await v.$('#qexam .undo'))?[...Array(await v.locator('#qexam .opt').count()).keys()]:[0])await v.click(`#qexam .opt[data-k="${o}"]`)}
await v.waitForFunction(()=>!document.body.classList.contains('playing'));ok('exam plays to the end',(await v.textContent('#qexam h3'))==='18 מתוך 18 נכון'&&(await texts()).at(-1)==='סיימתם את המבחן.');
// real recordings: the spoken word is marked, and the page and the voice move together. Also inside the frame of the old address
const words=()=>{const l=[...document.querySelectorAll('.track .t span')].filter(e=>!e.children.length),w=document.querySelector('.word');return{n:l.indexOf(w),w:w?.textContent,y:scrollY,top:w?.getBoundingClientRect().top,playing:document.body.classList.contains('playing')}};
for(const at of['tanakh.html','old']){const p=await open();await p.route('**/old',r=>r.fulfill({contentType:'text/html',body:'<meta name=viewport content="width=device-width"><iframe src="/tanakh.html" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>'}));
  await p.addInitScript(()=>{window.starts=[];const P=AudioBufferSourceNode.prototype,f=P.start;P.start=function(a,b){if(a!==undefined)starts.push(b);return f.call(this,a,b)}});
  await p.goto(S+at);const f=at==='old'?p.frames()[1]:p.mainFrame(),s=await p.context().newCDPSession(p),now=()=>f.evaluate(words);await p.waitForTimeout(600);
  const t=(type,y)=>s.send('Input.dispatchTouchEvent',{type,touchPoints:y==null?[]:[{x:200,y}]}),hold=async dy=>{await t('touchStart',400);for(let i=1;i<=12;i++){await t('touchMove',400+dy*i/12);await p.waitForTimeout(16)}await p.waitForTimeout(60)},let_go=async()=>{await t('touchEnd');await p.waitForTimeout(60)};
  await f.locator('[data-part="2-story"]').tap();await p.waitForTimeout(3500);const a=await now();ok(at+': a word is marked near the reading line',a.n>0&&a.top>150&&a.top<420,JSON.stringify(a));
  await p.waitForTimeout(1500);const b=await now();ok(at+': the mark and the page move with the voice',b.n>a.n&&b.y>a.y);
  await hold(26);const c=await now();ok(at+': a small drag goes back a few words',c.n<b.n&&c.n>=b.n-9,JSON.stringify([b,c]));
  const silent=await f.evaluate(()=>starts.length);await p.waitForTimeout(400);ok(at+': silent while the finger holds the page',await f.evaluate(()=>starts.length)===silent&&(await now()).n===c.n);
  await let_go();await p.waitForTimeout(350);const d=await now(),st=await f.evaluate(()=>starts.at(-1));ok(at+': goes on from the marked word',d.playing&&d.n>=c.n&&d.n<=c.n+2&&st>0,JSON.stringify([c,d,st]));
  await hold(-220);const e=await now();ok(at+': a long drag skips ahead',e.n>d.n+8);await let_go();await p.waitForTimeout(500);
  await hold(-20);await p.waitForTimeout(2600);ok(at+': a lost finger does not silence it',await f.evaluate(()=>document.body.classList.contains('playing'))&&(await now()).n>e.n);await let_go();
  const was=await now();await f.locator('[data-part="2-story"],[data-part="2-learn"]').and(f.locator('.on')).tap();const g=await now();ok(at+': the button is at hand and stops',!g.playing);const at0=await f.evaluate(()=>starts.at(-1));
  await p.waitForTimeout(300);const part=await f.evaluate(()=>[...document.querySelectorAll('.play')].find(b=>{const r=b.getBoundingClientRect();return r.top>40&&r.top<90})?.dataset.part);await f.locator(`[data-part="${part}"]`).tap();await p.waitForTimeout(350);const h=await now(),z=await f.evaluate(()=>starts.at(-1));ok(at+': goes on from there',h.n>=was.n-4&&h.n<=was.n+6,JSON.stringify([part,was,at0,h,z]));}
// what a phone can do to the sound: a dead context, a clip that cannot be decoded, no network
const sick=async(how,part='3-story')=>{const p=await open();await p.addInitScript(how);await p.addInitScript(()=>{window.el=[];const f=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){if(!this.src.startsWith('data'))el.push(this);return f.call(this)}});
  await p.goto(S+'tanakh.html');await p.locator(`[data-part="${part}"]`).tap();return p};
const heard=p=>p.waitForFunction(()=>window.el.some(a=>!a.paused&&a.currentTime>.3),null,{timeout:9000}).then(()=>true,()=>false);
let x=await sick(()=>{BaseAudioContext.prototype.decodeAudioData=function(b,y,n){n(new Error('x'))}});ok('a clip that cannot be decoded plays the other way',await heard(x)&&!!await x.$('.word'));
x=await sick(()=>{Object.defineProperty(BaseAudioContext.prototype,'currentTime',{get:()=>0})});ok('a dead sound context: the other way',await heard(x));const w1=(await x.evaluate(words)).n;await x.waitForTimeout(1200);ok('and the mark still moves',(await x.evaluate(words)).n>w1);
x=await open();await x.route('**/audio/**',r=>r.abort());await x.goto(S+'tanakh.html');await x.locator('[data-part="3-story"]').tap();await x.waitForSelector('#tip:has-text("אין צליל")');ok('no recording: says so and stops',!(await x.evaluate(words)).playing);
await x.unroute('**/audio/**');await x.evaluate(()=>{window.starts=0;const P=AudioBufferSourceNode.prototype,f=P.start;P.start=function(...a){if(a.length)starts++;return f.apply(this,a)}});await x.locator('[data-part="3-story"]').tap();await x.waitForTimeout(800);ok('and the next press plays',await x.evaluate(()=>starts)===1&&(await x.evaluate(words)).playing);
// away and back
await x.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange',{bubbles:true}))});ok('stops when the app is left',!(await x.evaluate(words)).playing);await x.evaluate(()=>Object.defineProperty(document,'hidden',{value:false,configurable:true}));await x.locator('[data-part="4-story"]').tap();await x.waitForTimeout(800);ok('plays after coming back',await x.evaluate(()=>starts)===2);
ok('no script errors',!errs.length);if(errs.length)console.log(errs);
await br.close();console.log(bad?bad+' failed':'all passed');process.exit(bad?1:0)})().catch(e=>{console.error(e);process.exit(1)});
