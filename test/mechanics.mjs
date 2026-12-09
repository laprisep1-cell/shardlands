import { Game } from '../server/game.js';
import { SHRINES, WAYPOINTS, NPCS } from '../shared/world.js';
import { makeItem, makeStack, makeSetItem } from '../server/loot.js';
import { addItem } from '../server/inventory.js';
const store = { data:{}, hash:t=>t, get(k){return this.data[k]||null}, put(k,v){this.data[k]=v}, save(){} };
const g = new Game(store); const out=[];
const ws={readyState:1,send:(s)=>out.push(JSON.parse(s))};
const p = g.join(ws,{name:'Tess',token:'x'.repeat(20),cls:2});
const ok=(c,m)=>{ console.log((c?'OK  ':'FAIL')+' '+m); if(!c) process.exitCode=1; };
// attributes
p.h.lvl=12; p.h.gold=99999; g.refresh(p);
const hp0=p.st.mhp; g.handle(p,{t:'attr',k:'vit',n:5}); ok(p.st.mhp===hp0+50,'vitality adds life');
g.handle(p,{t:'attr',k:'might',n:99}); ok(p.h.attr.might===28,'points capped at available ('+p.h.attr.might+')');
// skill 3 whirlwind
p.x=WAYPOINTS[1].x; p.y=WAYPOINTS[1].y; g.spawnEnemy('slime',p.x+1,p.y,3,false);
g.handle(p,{t:'skill',k:3,ang:0}); for(let i=0;i<62;i++) g.tick(); ok(p.spin<=0 && p.h.kills>=1,'whirlwind spins and kills');
// gems & sockets
const sw=makeItem('armor',10,2,2); sw.sockets=2; addItem(p.h.inv,sw); addItem(p.h.inv,makeStack('ruby2',4));
const ruby=p.h.inv.items.find(i=>i.kind==='ruby2');
g.handle(p,{t:'socket',gem:ruby.id,item:sw.id}); ok(sw.gems.length===1 && ruby.n===3,'gem socketed');
g.handle(p,{t:'equip',id:sw.id}); ok(p.st.dmg>=10+56,'socketed ruby + might counted ('+p.st.dmg+')');
p.x=NPCS.smith.x; p.y=NPCS.smith.y;
g.handle(p,{t:'combine',kind:'ruby2'}); ok(p.h.inv.items.some(i=>i.kind==='ruby3'),'3 gems combine into flawless');
g.handle(p,{t:'unsocket',id:sw.id}); ok(sw.gems.length===0 && p.h.inv.items.some(i=>i.kind==='ruby2'),'unsocket returns gem');
g.handle(p,{t:'respec'}); ok(p.h.attr.might===0,'respec at smith');
// sets
for (const sl of ['helm','armor','gloves','boots']) p.h.eq[sl]=makeSetItem('oak',sl,12,2);
g.refresh(p); ok(p.st.sets.oak===4 && p.st.legs.includes('regen'),'4-piece set bonus active');
// gambling
p.x=NPCS.merchant.x; p.y=NPCS.merchant.y; const gold0=p.h.gold; const n0=p.h.inv.items.length;
g.handle(p,{t:'gamble',slot:'ring'}); ok(p.h.inv.items.length===n0+1 && p.h.gold<gold0,'gamble buys a mystery ring');
// shrine
const sh=SHRINES[0]; p.x=sh.x; p.y=sh.y; g.tick(); ok(p.buffs[sh.type]>0,'shrine buff '+sh.type);
// waypoints
p.x=WAYPOINTS[2].x; p.y=WAYPOINTS[2].y; g.tick(); ok(p.h.wps.includes('mid'),'waypoint discovered');
g.handle(p,{t:'wp',id:'camp'}); ok(Math.abs(p.y-(WAYPOINTS[0].y+1.2))<0.01,'waypoint travel to camp');
// elite affixes & treasure goblin
p.x=WAYPOINTS[1].x; p.y=WAYPOINTS[1].y;
g.spawnPack('wolf',p.x+5,p.y,5,true,3); const el=[...g.enemies.values()].filter(e=>e.elite);
ok(el.length>=2 && el.every(e=>e.affName===el[0].affName),'champion pack shares affixes: '+el[0].affName);
const gob=g.spawnEnemy('tgoblin',p.x+3,p.y,5,false); const x0=gob.x;
for(let i=0;i<20;i++) g.tick(); ok(Math.hypot(gob.x-p.x,gob.y-p.y)>3,'goblin flees');
gob.hp=1; g.hurtEnemy(gob,p,1); ok([...g.ground.values()].filter(x=>x.owner==='tess').length>=6,'goblin drops a pile');
// bounty
const b=p.h.bounties[0]; b.kind='kill'; b.target='slime'; b.n=1; b.have=0; const bid=b.id;
g.spawnEnemy('slime',p.x+1,p.y,1,false); const sl=[...g.enemies.values()].find(e=>e.type==='slime'); sl.hp=1; g.hurtEnemy(sl,p,1);
ok(!p.h.bounties.some(x=>x.id===bid) && p.h.bounties.length===3,'bounty completes and is replaced');
// meteor event
for (const e of [...g.enemies.keys()]) g.enemies.delete(e);
g.eventT=1; g.manageEvent(); ok(!!g.event,'meteor event spawns');
p.x=g.event.x; p.y=g.event.y+1; g.manageEvent(); ok(g.event.state==='active' && g.event.mobs.size>0,'event wave 1 starts');
let guard=0; while(g.event && guard++<20){ for(const id of [...g.event.mobs]){const e=g.enemies.get(id); if(e){e.hp=1; g.hurtEnemy(e,p,1);} } g.manageEvent(); g.manageEvent(); g.manageEvent(); }
ok(!g.event,'event completed after waves');
// leaderboard
store.data.tess=p.h; g.updateLeaderboard(); ok(g.lb[0][0]==='Tess','leaderboard lists hero');
// snapshot shape
g.tickN=4; g.snapshot(); const s=out.filter(m=>m.t==='s').pop(); ok(s.me.length===14 && Array.isArray(s.sh) && 'evt' in s,'snapshot carries new fields');
