// Backup round trip against a real server process: wipe the data file, rejoin with the backup.
import { spawn } from 'node:child_process'; import WebSocket from 'ws'; import fs from 'node:fs';
const PORT=18700, DATA='/tmp/bk.json'; try{fs.unlinkSync(DATA)}catch{}
const run=()=>{const s=spawn(process.execPath,['server/index.js'],{env:{...process.env,PORT,DATA_FILE:DATA,HERO_SECRET:'s3cret'},stdio:['ignore','pipe','inherit']}); return new Promise(r=>s.stdout.once('data',()=>r(s)));};
const join=(extra)=>new Promise(r=>{const ws=new WebSocket(`ws://localhost:${PORT}/ws`);let bk=null,welcome=null;ws.on('open',()=>ws.send(JSON.stringify({t:'join',name:'Keeper',token:'k'.repeat(24),cls:1,...extra})));ws.on('message',raw=>{const m=JSON.parse(raw);if(m.t==='welcome')welcome=m;if(m.t==='backup')bk=m;if(m.t==='err')r({err:m.m});if(welcome&&bk){ws.close();r({welcome,bk});}});});
let srv=await run(); const a=await join(); srv.kill('SIGTERM'); await new Promise(r=>setTimeout(r,300));
fs.writeFileSync(DATA,'{}'); // simulate a redeploy wiping heroes
const hero=JSON.parse(a.bk.data); hero.lvl=17; // pretend we had progress... must NOT be accepted if tampered
srv=await run();
const tampered=await join({backup:{data:JSON.stringify(hero),sig:a.bk.sig}});
console.log('tampered backup rejected:', tampered.welcome && tampered.welcome.hero.lvl===1);
srv.kill('SIGTERM'); await new Promise(r=>setTimeout(r,300)); fs.writeFileSync(DATA,'{}'); srv=await run();
const b=await join({backup:{data:a.bk.data,sig:a.bk.sig}});
console.log('restored with original id/items:', b.welcome && b.welcome.hero.created===JSON.parse(a.bk.data).created);
srv.kill('SIGTERM'); process.exit(0);
