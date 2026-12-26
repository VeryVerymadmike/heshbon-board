/* Checks the test's versions: every answer is worked out again from the numbers in the question, the spoken numbers match the written ones, and the sums in the solutions are right.
   node tests/numbers.mjs */
import fs from'node:fs';import vm from'node:vm';
const w={};vm.runInNewContext(fs.readFileSync(new URL('../lessons.js',import.meta.url),'utf8'),{window:w});
const idea=w.LESSONS.flatMap(c=>c.ideas).find(i=>i.test),sets=[idea.asks,...idea.more];
let bad=0;const ok=(n,c,x='')=>{if(!c){bad++;console.log('FAIL',n,x)}};
const gcd=(a,b)=>b?gcd(b,a%b):a,ratio=(...a)=>{const k=a.some(x=>x%1)?10:1,b=a.map(x=>Math.round(x*k)),g=b.reduce(gcd);return b.map(x=>x/g).join(':')};
const nums=t=>(t.replace(/(\d),(?=\d{3})/g,'$1').match(/\d+(\.\d+)?/g)||[]).map(Number);
const share=(sum,a,b)=>[sum*a/(a+b),sum*b/(a+b)];
/* question by place: numbers written in it -> answer */
const solve=[
  ([n,a,b])=>share(n,a,b),([a,b])=>ratio(a,b-a),([f,o])=>String(f*o/.5),([p,b])=>String((p-b)/2),a=>ratio(...a),
  ([a,b,c])=>share(c,a,b),([a,b,c])=>String(a*b/c),([k,s,a,b])=>{const u=(k-s)/(a-b);return[u*a,u*b]},
  ([a,k,n])=>String(Math.floor((a-n)*k/a)),([m,c,t])=>String(m*c/t),([c,k])=>ratio(c,k*100000),([m,t])=>ratio(m,t),
  ([f,a,b,t,c,d])=>ratio(f*b/a,t*d/c)];
/* number words, both genders */
const F=['','אחת','שתיים','שלוש','ארבע','חמש','שש','שבע','שמונה','תשע','עשר'],M=['','אחד','שניים','שלושה','ארבעה','חמישה','שישה','שבעה','שמונה','תשעה','עשרה'],T=['','','עשרים','שלושים','ארבעים','חמישים','שישים','שבעים','שמונים','תשעים'],H=['','מאה','מאתיים',...F.slice(3).map(x=>x+' מאות')];
const words=n=>{if(n%1)return words(Math.floor(n)).map(x=>x+' וחצי');
  if(n>=1000)return n===1000?['אלף']:words(n/1000).map(x=>x+' אלף');
  if(n>=100){const h=H[n/100|0];return n%100?words(n%100).map(x=>h+' ו'+x):[h]}
  if(n>=20)return n%10?[F,M].map(g=>T[n/10|0]+' ו'+g[n%10]):[T[n/10]];
  if(n>10)return[(n===12?'שתים':F[n-10])+' עשרה',(n===12?'שנים':M[n-10])+' עשר'];
  return n===2?['שתיים','שניים','שתי','שני']:[F[n],M[n]]};
const FRACTION={3:'שליש',4:'רבע',5:'חמישית'};
sets.forEach((s,v)=>{ok('13 questions',s.length===13);s.forEach((a,i)=>{const at=`version ${v} question ${i+1}`,N=a.q.flatMap(l=>nums(l[0]));
  const want=solve[i](i===2?a.q.flatMap(l=>nums(l[0])):N),got=a.n||a.ok[0];ok(at+' answer',String(want)===String(got),`${want} / ${got}`);
  ok(at+' whole and positive',[].concat(got).join(':').split(':').every(x=>Number.isInteger(+x)&&+x>0));
  for(const[t,say]of a.q)for(const n of nums(t.replace('{1//','{'))){const W=/1\/\//.test(t)?[FRACTION[n]]:words(n);
    ok(at+' spoken '+n,W.some(x=>new RegExp(`(^|[ ,ולב])${x}(?=$|[ ,.])`).test(say))||(n===1&&/קילומטר אחד|מטר אחד/.test(say)),say)}
  // sums in the solution: every a=b, with x left out
  for(const p of a.sol.match(/\{[^}]*\}/g)){const side=p.slice(1,-1).replace(/(\d),(?=\d{3})/g,'$1').split(/=|≈/);if(side.length<2||/x/.test(p))continue;
    const val=t=>/^[\d.\s:]+$/.test(t)&&side.every(z=>/:/.test(z))?ratio(...nums(t)):+Function('return '+t.replace(/·/g,'*').replace(/\/\/|:/g,'/'))().toFixed(i===8?1:6);
    ok(at+' solution '+p,String(val(side[0]))===String(val(side[1])),side.map(val).join(' / '))}
  const x=/\{(\d+)x=(\d+)\}\s+\{x=(\d+)\}/.exec(a.sol);if(x)ok(at+' x',x[1]*x[3]==x[2]&&x[3]===a.ok[0]);
  // the answer is written in the solution
  ok(at+' answer in solution',[].concat(got).every(g=>a.sol.replace(/(\d),(?=\d{3})/g,'$1').includes(g)),a.sol)})});
sets[0].forEach((a,i)=>ok(`question ${i+1} differs between versions`,new Set(sets.map(s=>JSON.stringify(s[i].q))).size===3));
const orders=[];for(let n=0;n<30;n++){const t=w.testOf(idea,n);ok('order '+n,[...t.ids].sort((a,b)=>a-b).join()===[...Array(13).keys()].join()&&t.ids.indexOf(3)<t.ids.indexOf(4)&&t.asks.every((a,k)=>a===sets[n%3][t.ids[k]]));orders.push(t.ids.join())}
ok('orders differ',new Set(orders).size===30);
console.log(bad?bad+' failed':'all passed',orders.slice(0,3).join('  '));process.exit(bad?1:0);
