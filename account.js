/* Login and private progress. API is the address of the service in api/ (ending in /api); while it is empty the board works without login. */
window.API='https://heshbon-board.vercel.app/api';
/* ?parent: a sample of the lessons for parents. It starts clean each time, and nothing is kept or sent */
window.SAMPLE=location.search==='?parent';
window.disk=(m=>window.SAMPLE?{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}:{getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v),removeItem:k=>localStorage.removeItem(k)})(new Map());
window.api=async(path,body,token,keepalive)=>{
  let r,d={};
  try{r=await fetch(window.API+path,{method:body?'POST':'GET',keepalive:!!keepalive,headers:{...(body&&{'Content-Type':'application/json'}),...(token&&{Authorization:'Bearer '+token})},body:body&&JSON.stringify(body)})}
  catch{throw Object.assign(new Error('offline'),{code:'offline'})}
  try{d=await r.json()}catch{}
  if(!r.ok)throw Object.assign(new Error(d.error||'server'),{code:d.error||'server',minutes:d.minutes});
  return d};
window.apiText=e=>({offline:'אין חיבור לאינטרנט. נסה שוב.',wrong_login:'המספר או הקוד לא נכונים.',locked:`יותר מדי ניסיונות. נסה שוב בעוד ${e.minutes} דקות.`,bad_phone:'מספר הטלפון לא תקין.',bad_pin:'הקוד קצר מדי, או שיש בו תווים שאינם ספרות.',exists:'כבר רשום.',signed_out:'צריך להיכנס שוב.'})[e.code]||'משהו השתבש. נסה שוב.';

window.Account=(()=>{
  const COURSE='ratio',TEST='תרגול מסכם'; // TEST: the lesson that is a test
  const get=k=>{try{return JSON.parse(disk.getItem(k))}catch{return null}},set=(k,v)=>{try{v==null?disk.removeItem(k):disk.setItem(k,JSON.stringify(v))}catch{}};
  const on=()=>!!window.API&&!window.SAMPLE,token=()=>get('board-token'),queue=()=>get('board-queue')||[];
  const doneList=()=>{try{return(disk.getItem('board-done')||'').split('|').filter(Boolean)}catch{return[]}};
  /* the test on this phone: which time it is, and the questions answered: place in the list -> 1 right, 0 wrong; since: when the first was answered, as the server knows it */
  const test=()=>get('board-test')||{round:0,marks:{}},ask=token=>window.api(`/progress?course=${COURSE}&test=${encodeURIComponent(TEST)}`,null,token);
  let timer=0,busy=false,again=false,late=null;
  const slim=s=>s&&typeof s.at==='number'&&s.phase?{topic:String(s.topic||''),phase:s.phase,q:Number(s.q)||0,wrong:Number(s.wrong)||0,at:Math.round(s.at)}:null;
  async function push(leaving){
    if(!on()||!token()||document.getElementById('login')?.tagName==='DIV')return;if(busy&&!leaving){again=true;return}
    busy=true;clearTimeout(timer);
    const s=get('board-state'),results=queue().slice(0,100),done=[...new Set([...doneList(),...(Array.isArray(s?.done)?s.done.map(String):[])])];
    try{await window.api('/progress',{course:COURSE,state:slim(s),done,results,test:{topic:TEST,round:test().round}},token(),leaving);
      const sent=new Set(results.map(r=>r.id)),left=queue().filter(r=>!sent.has(r.id));set('board-queue',left.length?left:null);if(left.length&&results.length)again=true}
    catch(e){if(e.code==='signed_out'){set('board-token',null);if(!leaving)login()}}
    busy=false;if(again){again=false;soon()}}
  const soon=()=>{if(!on())return;clearTimeout(timer);timer=setTimeout(push,2500)};
  /* what the server knows is added to this phone; the newer place wins. Returns true when something changed */
  function merge(r){
    let changed=false;const old=test(),now=r.test||old;
    if(now.round>old.round){ // a parent restarted the test: it opens next, unless another phone has begun it
      try{disk.setItem('board-done',doneList().filter(t=>t!==TEST).join('|'))}catch{}
      const s=get('board-state');if(s)set('board-state',{...s,done:(Array.isArray(s.done)?s.done:[]).filter(t=>t!==TEST)});
      set('board-test',{round:now.round,since:now.since,marks:Object.fromEntries(now.marks)});changed=true;
      if(!now.marks.length){set('board-state',{topic:TEST,phase:'show',q:0,wrong:0,at:Date.now(),done:[...new Set([...doneList(),...r.done])],ink:'[]'});return true}}
    else if(now.round===old.round){const m={...Object.fromEntries(now.marks||[]),...old.marks};if(r.test&&(Object.keys(m).length>Object.keys(old.marks).length||(now.since&&!old.since))){set('board-test',{round:old.round,since:now.since,marks:m});changed=true}}
    const s=get('board-state'),here=[...new Set([...doneList(),...(Array.isArray(s?.done)?s.done.map(String):[])])],all=[...new Set([...here,...r.done])];
    if(all.length>here.length){try{disk.setItem('board-done',all.join('|'))}catch{}changed=true}
    if(r.state&&!(s&&s.at>=r.state.at)){set('board-state',{...r.state,done:all,ink:'[]'});changed=true}
    return changed}
  /* signed in, but these lessons are not this student's */
  function empty(){const d=document.createElement('div');d.id='login';const h=document.createElement('h2');h.textContent='השיעורים שלך עוד לא מוכנים';const b=document.createElement('button');b.textContent='כניסה אחרת';b.onclick=()=>{set('board-token',null);location.reload()};d.append(h,b);cover(d)}
  const cover=f=>{document.getElementById('login')?.remove();document.getElementById('subjects')?.remove();document.body.append(f);for(const e of document.body.children)if(e!==f)e.inert=true};
  /* after sign-in: which subject today. Asked once each time the app is opened; the Bible page's arrow leads back here */
  function choose(){
    try{if(sessionStorage.getItem('subject')==='math'){return}}catch{}
    if(document.getElementById('subjects')||document.getElementById('login'))return;
    const d=document.createElement('div');d.id='subjects';d.innerHTML='<h2>מה לומדים היום?</h2><button data-s="math">מתמטיקה</button><button data-s="tanakh">תנ״ך</button><button data-s="science">מדעים</button>';cover(d);
    d.onclick=e=>{const s=e.target.dataset.s;if(s==='tanakh'||s==='science')location.href=s+'.html';
      if(s==='math'){try{sessionStorage.setItem('subject','math')}catch{}d.remove();for(const x of document.body.children)x.inert=false;document.getElementById('go')?.focus()}}}
  const subjects=()=>{try{sessionStorage.removeItem('subject')}catch{}location.reload()};
  async function login(){
    if(document.getElementById('login'))return;
    const f=document.createElement('form');f.id='login';f.innerHTML=`<h2>כניסה ללוח</h2><label>מספר טלפון<input name="phone" type="tel" inputmode="tel" autocomplete="username" dir="ltr" required></label><label>קוד<input name="pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8" dir="ltr" required></label><p role="alert"></p><button>כניסה</button>`;
    cover(f);
    f.onsubmit=async e=>{e.preventDefault();const b=f.querySelector('button'),m=f.querySelector('[role=alert]');b.disabled=true;m.textContent='';
      try{const r=await window.api('/login',{phone:f.phone.value,pin:f.pin.value});
        if(r.role==='parent'){location.href='parent.html';return}
        if(!r.courses.includes(COURSE)){set('board-token',r.token);return empty()}
        const before=get('board-user'); // progress already on this phone goes to the first student who signs in here
        if(before&&before!==r.id){set('board-state',null);set('board-queue',null);set('board-test',null);try{disk.removeItem('board-done')}catch{}}
        set('board-user',r.id);set('board-token',r.token);
        merge(await ask(r.token));await push();location.reload()}
      catch(x){m.textContent=window.apiText(x);b.disabled=false}}}
  return{COURSE,TEST,test,
    /* the page calls these */
    subjects,
    saved:soon,
    /* tries: the answers given, the right one last */
    result(topic,q,wrong,shown,tries){
      const t=test();if(topic===TEST)set('board-test',{...t,marks:{...t.marks,[q]:wrong||shown?0:1}});
      if(!on())return;set('board-queue',[...queue(),{id:crypto.randomUUID(),topic,q,wrong,shown:!!shown,round:topic===TEST?t.round:0,tries,at:Date.now()}]);soon()},
    /* between exercises: true when a restarted test was waiting for this one to end, and the page is about to reload */
    turn(){if(!late)return false;merge(late);location.reload();return true},
    /* untouched(): nothing begun since the page opened. free(): not in the middle of an exercise */
    async start(untouched,free){
      if(!on())return;if(!token())return login();choose();
      const restarted=r=>{if(!(r.test?.round>test().round))return false;if(free()){merge(r);location.reload()}else late=r;return true};
      addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')push(true);else if(token())ask(token()).then(restarted).catch(()=>{})});addEventListener('online',soon);
      try{const r=await ask(token());if(untouched()){if(merge(r))return location.reload()}else restarted(r)}
      catch(e){if(e.code==='signed_out'){set('board-token',null);return login()}if(e.code==='no_course')return empty()}
      soon()}}
})();

/* A page kept open, or on the Home Screen, updates itself: on opening and on coming back to the front it compares its files with the site.
   ready() says whether a reload would interrupt anything; always reloads after a minute away, for pages whose data changes. */
window.keepFresh=(ready,always)=>{
  const files=[location.pathname,...[...document.scripts].map(s=>s.src).filter(Boolean)],read=cache=>Promise.all(files.map(async f=>{const r=await fetch(f,{cache});if(!r.ok)throw 0;return r.text()})).then(t=>t.join('\n'));
  const mine=read('force-cache');let away=0,busy=false;mine.catch(()=>{});
  const last=()=>{try{return+sessionStorage.getItem('fresh-at')||0}catch{return Date.now()}}; // no storage, no reload: it could repeat for ever
  async function look(){
    if(busy)return;busy=true;
    try{const old=always&&away&&Date.now()-away>60e3,now=await read('no-cache');
      if((old||now!==await mine)&&ready()&&document.visibilityState==='visible'&&Date.now()-last()>30e3){sessionStorage.setItem('fresh-at',Date.now());location.reload()}}catch{}
    busy=false}
  addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')away=Date.now();else look()});
  addEventListener('pageshow',e=>{if(e.persisted)look()});
  look()};
