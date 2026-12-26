/* Runs the service with an in-memory database for tests/e2e.cjs: node tests/server.js */
import{createServer}from'node:http';
import{PGlite}from'@electric-sql/pglite';
import{open,handle}from'../lib/service.js';
const pg=new PGlite(),q=async(t,p)=>(await pg.query(t,p)).rows;
const db={q,tx:l=>pg.transaction(async x=>{const r=[];for(const[t,p]of l)r.push((await x.query(t,p)).rows);return r})};
const env=open(db),h=(await env);
const hash=async t=>{const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(h.PEPPER),{name:'HMAC',hash:'SHA-256'},false,['sign']);return Buffer.from(await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(t))).toString('hex')};
for(const[i,p]of['0501112222','0501113333'].entries())await q("INSERT INTO users VALUES($1,'parent','p',$2,$3,$4,'[]',1)",['p'+i,p.slice(-3),await hash('phone:'+p),await hash(`pin:p${i}:6543`)]);
await open(db); // as on a restart: these accounts become the managers
createServer(async(m,r)=>{const b=[];for await(const c of m)b.push(c);
  if(m.headers.origin==='http://localhost:8080')m.headers.origin='https://veryverymadmike.github.io';
  const a=await handle(new Request('http://x'+m.url,{method:m.method,headers:{...m.headers,'x-real-ip':'1.1.1.1'},body:b.length?Buffer.concat(b):undefined}),()=>env);
  const H=Object.fromEntries(a.headers);H['access-control-allow-origin']='http://localhost:8080';r.writeHead(a.status,H);r.end(await a.text())}).listen(8787,()=>console.log('ready'));
