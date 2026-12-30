import 'dotenv/config';
import mariadb from 'mariadb';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
(async()=>{
 const u=new URL(process.env.DATABASE_URL!);
 const c=await mariadb.createConnection({host:u.hostname,port:+(u.port||3306),user:decodeURIComponent(u.username),password:decodeURIComponent(u.password),database:u.pathname.slice(1)});
 const r:any[]=await c.query("select distinct thumbnail t from products where deleted_at is null and status='accepted_admin' and thumbnail like '/uploads/%'"); await c.end();
 const all=r.map(x=>x.t as string).filter(t=>/^\/uploads\/[\w\/-]+\.(jpe?g|png|webp|gif|avif)$/i.test(t));
 const todo=all.filter(t=>!existsSync(join('storage',t)));
 console.log('paths',r.length,'valid',all.length,'missing',todo.length);
 let ok=0,bytes=0,i=0; const bad:string[]=[]; const end=Date.now()+100_000;
 await Promise.all(Array.from({length:8},async()=>{ while(i<todo.length&&Date.now()<end){ const t=todo[i++]; try{
   const res=await fetch('https://yallahsell.com'+t,{signal:AbortSignal.timeout(20000)});
   if(!res.ok||!res.headers.get('content-type')?.startsWith('image/')) throw Error(String(res.status));
   const b=Buffer.from(await res.arrayBuffer()); const f=join('storage',t); mkdirSync(dirname(f),{recursive:true}); writeFileSync(f,b,{flag:'wx'}); ok++; bytes+=b.length;
 }catch(e){bad.push(t+' '+(e as Error).message)} } }));
 console.log('saved',ok,(bytes/1e6).toFixed(1)+' MB','not reached',todo.length-i,'failed',bad.length,bad.slice(0,8));
})();
