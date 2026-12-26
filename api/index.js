/* The login and progress service on Vercel. The database address comes from the connected Neon database. */
import{neon}from'@neondatabase/serverless';
import{open,handle}from'../lib/service.js';
let ready;
function env(){
  return ready??=(async()=>{const sql=neon(process.env.DATABASE_URL);
    return open({q:(t,p)=>sql.query(t,p),tx:l=>sql.transaction(l.map(([t,p])=>sql.query(t,p)))})})().catch(e=>{ready=undefined;throw e})}
const run=req=>handle(req,env);
export{run as GET,run as POST,run as OPTIONS};
