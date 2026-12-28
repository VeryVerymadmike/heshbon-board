/* Pages update themselves. Serves a copy of the site with GitHub Pages' ten-minute cache; needs tests/server.js on 8787. */
const{chromium,devices}=require('playwright'),http=require('http'),fs=require('fs'),path=require('path');
const ROOT=path.join(__dirname,'..'),S='http://localhost:8080/',API='http://localhost:8787/api';let ver='';
const type={'.html':'text/html','.js':'text/javascript','.webmanifest':'application/manifest+json'};
http.createServer((q,r)=>{const f=path.join(ROOT,new URL(q.url,S).pathname.replace(/\/$/,'/index.html'));
  if(!fs.existsSync(f)){r.writeHead(404);return r.end()}
  let b=fs.readFileSync(f);
  if(f.endsWith('account.js'))b=b.toString().replace(/window\.API='[^']*'/,`window.API='${API}'`);
  if(f.endsWith('.html'))b=b.toString().replace('</body>',`<!--v${ver}--></body>`);
  const tag=`"${require('crypto').createHash('md5').update(b).digest('hex')}"`,H={'Content-Type':type[path.extname(f)]||'application/octet-stream','Cache-Control':'max-age=600',ETag:tag};
  if(q.headers['if-none-match']===tag){r.writeHead(304,H);return r.end()}
  r.writeHead(200,H);r.end(b)}).listen(8080);
let bad=0;const ok=(n,c)=>{console.log(c?'ok  ':'FAIL',n);if(!c)bad++};
(async()=>{
const br=await chromium.launch(),open=async()=>{const c=await br.newContext({...devices['iPhone 13']}),p=await c.newPage();p.loads=0;p.on('load',()=>p.loads++);await p.addInitScript(()=>sessionStorage.setItem('subject','math'));
  await p.addInitScript(()=>{let v='visible';Object.defineProperty(document,'visibilityState',{get:()=>v});window.turn=x=>{v=x;document.dispatchEvent(new Event('visibilitychange',{bubbles:true}))}});return p};
const back=async(p,ms=1500)=>{await p.evaluate(()=>{turn('hidden');turn('visible')});await p.waitForTimeout(ms)};
const late=p=>p.evaluate(()=>sessionStorage.removeItem('fresh-at'));
const shows=(p,v)=>p.evaluate(v=>document.documentElement.innerHTML.includes('<!--v'+v+'-->'),v);
const P=await open();await P.goto(S+'parent.html');await P.fill('[name=phone]','0501113333');await P.fill('[name=pin]','6543');
ver='2';await back(P);ok('typing is not interrupted',P.loads===1&&await P.inputValue('[name=pin]')==='6543');
await P.click('form button');await P.waitForSelector('summary');await back(P);
ok('parent page updates',await shows(P,'2'));await P.waitForSelector('summary');ok('and stays signed in',!(await P.$('main>form')));
const n=P.loads;await back(P);ok('no reload without a new version',P.loads===n);
const Q=await P.context().newPage();const m=await(await Q.goto(S+'parent.webmanifest')).json();await Q.goto(new URL(m.start_url,S).href);await Q.waitForSelector('summary');ok('Home Screen address is the parent page, signed in',true);await Q.close();
// a cached old copy, opened again
ver='3';await late(P);await P.goto('about:blank');await P.goto(S+'parent.html');await P.waitForTimeout(2000);ok('old cached copy updates on opening',await shows(P,'3'));
// the board, signed in as nobody: service switched off by an empty address
const B=await open();await B.route('**/progress*',r=>r.fulfill({json:{id:'x',state:null,done:[]},headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}}));
await B.goto(S+'lessons.js');await B.evaluate(()=>localStorage.setItem('board-token','"x"'));await B.goto(S);await B.waitForTimeout(500);
await B.click('#go');await B.click('#go');await B.click('#go');await B.fill('#boxes input','5');const b=B.loads;
ver='4';await back(B);ok('exercise is not interrupted',B.loads===b&&await B.inputValue('#boxes input')==='5');
await B.fill('#boxes input','3');await B.click('#go');await B.waitForTimeout(300);await back(B,2000);
ok('board updates once the exercise is solved',B.loads===b+1&&await shows(B,'4'));
ok('progress kept',(await B.textContent('#go'))==='ממשיכים'&&(await B.textContent('#topic')).includes('✓ מה זה יחס'));
await br.close();console.log(bad?bad+' failed':'all passed');process.exit(bad?1:0)})().catch(e=>{console.error(e);process.exit(1)});
