const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = Number(process.env.PORT || 4173);
const rooms = new Map();
const PUBLIC = path.join(__dirname, 'public');

const categories = [
  { name: 'MOVIE MOMENTS', clues: [
    ['Groundhog Day: Phil realizes changing everyone else will not fix his life. Which Step best fits?', 'Step 1 or Step 4 — recognizing the real problem and examining his own patterns.'],
    ['Finding Nemo: Marlin must stop trying to control every possible danger. Which Step fits?', 'Step 3 — letting go of control and acting with trust.'],
    ['The Lion King: Simba returns to face what he has avoided for years. Which Steps fit?', 'Steps 4–5 or Step 9 — facing the truth and repairing harm.'],
    ['Good Will Hunting: Will becomes honest about the pain beneath his defenses. Which Step?', 'Step 5 — admitting difficult truths to another person.'],
    ['LOTR: the quest succeeds partly because of mercy shown earlier to Gollum. Name the principle.', 'Grace, humility, or the limits of self-will. A strong explanation earns it.'] ] },
  { name: 'DEFECT DETECTIVE', clues: [
    ['“I’m not angry. I just sent six paragraphs explaining why everyone else is wrong.”', 'Resentment — with a side of denial.'],
    ['“I volunteered, then got furious nobody thanked me correctly.”', 'Approval-seeking or hidden expectations.'],
    ['“I call it being prepared, but I’m dictating everyone’s behavior.”', 'Control.'],
    ['“I compare my private struggle with someone else’s public success.”', 'Envy or self-pity.'],
    ['“I confess in a way that forces the injured person to comfort me.”', 'Self-centered remorse instead of accountability.'] ] },
  { name: 'AMENDS OR BAD IDEA?', clues: [
    ['Returning money you secretly took.', 'A direct amend, if it can be done safely.'],
    ['Calling an ex at midnight because “I need to clear my conscience.”', 'Potentially selfish or harmful; get guidance first.'],
    ['Being consistently present for your children instead of making another grand promise.', 'A living amend.'],
    ['Revealing something they never knew, mainly to relieve your guilt.', 'An amend requiring careful guidance; do not cause new harm.'],
    ['Apologizing while listing every reason the other person made you do it.', 'Not yet an amend.'] ] },
  { name: 'MYTHBUSTERS', clues: [
    ['An urge means recovery has failed. True or myth?', 'Myth. An urge is an experience, not a verdict.'],
    ['An apology and an amend are automatically the same. True or myth?', 'Myth. An amend includes repairing or changing behavior.'],
    ['Step 10 includes promptly addressing new mistakes. True or myth?', 'True.'],
    ['Acceptance means approving of everything that happened. True or myth?', 'Myth. Acceptance recognizes reality; it need not approve of it.'],
    ['Surrender and passivity are essentially identical. True or myth?', 'Myth. Surrender can mean accepting reality, then acting responsibly.'] ] },
  { name: 'WHAT HAPPENS NEXT?', clues: [
    ['You leave a meeting angry and want to send a confrontational text. Your next move?', 'Pause, call someone, examine your part, and respond when constructive.'],
    ['You discover halfway through an argument that you were wrong.', 'Admit it promptly without pivoting to the other person’s faults.'],
    ['You feel disconnected and want to isolate.', 'Take one small action that interrupts isolation.'],
    ['You do not know whether you owe an amend or just feel excessive guilt.', 'Write the facts, distinguish harm from discomfort, and seek guidance.'],
    ['Doing the right thing may not produce the outcome you want. Name the principle.', 'Surrendering the result.'] ] },
  { name: 'RECOVERY PLOT TWISTS', clues: [
    ['“I got exactly what I wanted and was still miserable.”', 'External solutions do not automatically solve an internal problem.'],
    ['“The problem remained, but I stopped organizing my entire life around it.”', 'Acceptance.'],
    ['“I forgave them, but they still were not allowed back into my house.”', 'Boundaries.'],
    ['“I made the amend, and they did not forgive me.”', 'Responsibility without controlling the outcome.'],
    ['“I helped someone, but I could not save them.”', 'Service without omnipotence.'] ] }
];

function board(mult = 1) {
  return categories.map((cat, ci) => ({ name: cat.name, clues: cat.clues.map((x, ri) => ({
    id: `${mult}-${ci}-${ri}`, question: x[0], answer: x[1], value: (ri + 1) * 100 * mult,
    played: false, dailyDouble: (mult === 1 && ci === 2 && ri === 3) || (mult === 2 && ((ci === 1 && ri === 2) || (ci === 5 && ri === 4)))
  })) }));
}

function clean(room, viewer) {
  const canRevealFinal = viewer === room.host || room.phase === 'final_reveal' || room.phase === 'finished';
  const final = {...room.final, submissions: Object.fromEntries(Object.entries(room.final.submissions).map(([id,s]) => [id,
    canRevealFinal || id === viewer ? s : {submitted: !!s.answer}
  ]))};
  return { code: room.code, phase: room.phase, round: room.round, board: room.boards[room.round - 1],
    players: room.players.map(({id,name,score,connected}) => ({id,name,score,connected})), active: room.active,
    buzzes: room.buzzes, timerEnds: room.timerEnds, final, message: room.message };
}
function code() { let c; do c = Array.from({length:4},()=> 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random()*24)]).join(''); while(rooms.has(c)); return c; }
function json(res, status, value) { res.writeHead(status, {'Content-Type':'application/json','Cache-Control':'no-store'}); res.end(JSON.stringify(value)); }
function body(req) { return new Promise((resolve,reject)=>{ let s=''; req.on('data',d=>{s+=d;if(s.length>1e6)req.destroy()}); req.on('end',()=>{try{resolve(s?JSON.parse(s):{})}catch(e){reject(e)}}); }); }
function roomFor(c) { return rooms.get(String(c||'').toUpperCase()); }
function player(room, token) { return room?.players.find(p=>p.id===token); }
function host(room, token) { return room && room.host === token; }

async function api(req,res,url) {
  const b = req.method === 'POST' ? await body(req) : {};
  if (url.pathname === '/api/health') return json(res, 200, {ok:true});
  if (url.pathname === '/api/create' && req.method === 'POST') {
    const c=code(), token=crypto.randomUUID(); rooms.set(c,{code:c,host:token,phase:'lobby',round:1,boards:[board(1),board(2)],players:[],active:null,buzzes:[],timerEnds:0,final:{category:'THE NEXT RIGHT THING',question:'A person is honest, makes amends, attends meetings, and helps others—but still tries to control everyone’s response to their recovery. What principle is their next growth area?',answer:'Surrender, humility, acceptance, detachment, or releasing outcomes—with a strong explanation.',revealed:false,submissions:{}},message:'Waiting for players…'}); return json(res,200,{code:c,token});
  }
  if (url.pathname === '/api/join' && req.method === 'POST') {
    const r=roomFor(b.code); if(!r)return json(res,404,{error:'Room not found'}); if(r.phase==='final_reveal'||r.phase==='finished')return json(res,409,{error:'Game already ending'});
    const id=crypto.randomUUID(); r.players.push({id,name:String(b.name||'Player').trim().slice(0,18)||'Player',score:0,connected:true}); return json(res,200,{code:r.code,token:id});
  }
  const r=roomFor(url.searchParams.get('code')||b.code); if(!r)return json(res,404,{error:'Room not found'});
  const viewer=url.searchParams.get('token')||b.token;
  if(url.pathname==='/api/state') return json(res,200,clean(r,viewer));
  if(url.pathname==='/api/start' && host(r,b.token)){r.phase='board';r.message='Choose a clue';return json(res,200,clean(r,viewer));}
  if(url.pathname==='/api/select' && host(r,b.token)){
    const clue=r.boards[r.round-1].flatMap(c=>c.clues).find(x=>x.id===b.id); if(!clue||clue.played)return json(res,400,{error:'Unavailable clue'});
    clue.played=true;r.active={...clue,answerVisible:false,wager:null,lockedPlayer:null};r.buzzes=[];r.phase=clue.dailyDouble?'daily_pick':'clue';r.timerEnds=0;r.message=clue.dailyDouble?'Daily Double! Choose the answering player.':'Read the clue, then open buzzing.';return json(res,200,clean(r,viewer));
  }
  if(url.pathname==='/api/daily-pick'&&host(r,b.token)&&r.phase==='daily_pick'){const p=player(r,b.playerId);if(!p)return json(res,400,{error:'Choose a player'});r.active.lockedPlayer=p.id;r.phase='daily_wager';r.message=`${p.name}, place your wager`;return json(res,200,clean(r,viewer));}
  if(url.pathname==='/api/wager' && req.method==='POST'){
    const p=player(r,b.token); if(r.phase==='daily_wager'&&p&&r.active.lockedPlayer===p.id){const max=Math.max(r.active.value,r.round===1?1000:2000,p.score);r.active.wager=Math.max(5,Math.min(max,Number(b.wager)||5));r.phase='daily_answer';r.timerEnds=Date.now()+20000;r.message=`${p.name} has 20 seconds`;return json(res,200,clean(r,viewer));}
    if(r.phase==='final_wager'&&p){const max=Math.max(0,p.score);r.final.submissions[p.id]={wager:Math.max(0,Math.min(max,Number(b.wager)||0)),answer:null};return json(res,200,clean(r,viewer));}
  }
  if(url.pathname==='/api/open-buzz'&&host(r,b.token)){r.phase='buzz';r.timerEnds=Date.now()+10000;r.buzzes=[];r.message='BUZZ!';return json(res,200,clean(r,viewer));}
  if(url.pathname==='/api/buzz'&&req.method==='POST'){const p=player(r,b.token);if(r.phase==='buzz'&&p&&!r.buzzes.includes(p.id)){r.buzzes.push(p.id);if(r.buzzes.length===1){r.phase='judging';r.timerEnds=Date.now()+8000;r.active.lockedPlayer=p.id;r.message=`${p.name} answers`;}}return json(res,200,clean(r,viewer));}
  if(url.pathname==='/api/reveal'&&host(r,b.token)){r.active.answerVisible=true;return json(res,200,clean(r,viewer));}
  if(url.pathname==='/api/judge'&&host(r,b.token)){
    const p=player(r,b.playerId||r.active?.lockedPlayer);if(p){const pts=r.active.wager??r.active.value;p.score+=b.correct?pts:-pts;}r.active=null;r.timerEnds=0;
    const left=r.boards[r.round-1].some(c=>c.clues.some(q=>!q.played));if(!left&&r.round===1){r.round=2;r.phase='board';r.message='Double Jeopardy!';}else if(!left){r.phase='final_wager';r.message='Final Jeopardy: submit your wagers';}else{r.phase='board';r.message='Choose the next clue';}return json(res,200,clean(r,viewer));
  }
  if(url.pathname==='/api/final-answer'&&req.method==='POST'){const p=player(r,b.token),s=p&&r.final.submissions[p.id];if(s){s.answer=String(b.answer||'').slice(0,300);return json(res,200,clean(r,viewer));}return json(res,400,{error:'Submit a wager first'});}
  if(url.pathname==='/api/final-stage'&&host(r,b.token)){if(r.phase==='final_wager'){r.phase='final_answer';r.final.revealed=true;r.timerEnds=Date.now()+30000;r.message='30 seconds';}else if(r.phase==='final_answer'){r.phase='final_reveal';r.timerEnds=0;r.message='Reveal and judge each response';}return json(res,200,clean(r,viewer));}
  if(url.pathname==='/api/final-judge'&&host(r,b.token)){const p=player(r,b.playerId),s=r.final.submissions[b.playerId];if(p&&s&&!s.judged){p.score+=b.correct?s.wager:-s.wager;s.judged=true;s.correct=!!b.correct;}return json(res,200,clean(r,viewer));}
  if(url.pathname==='/api/finish'&&host(r,b.token)){r.phase='finished';r.message='Thanks for playing';return json(res,200,clean(r,viewer));}
  return json(res,403,{error:'Not allowed'});
}

const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');if(url.pathname.startsWith('/api/'))return await api(req,res,url);let file=url.pathname==='/'?'index.html':url.pathname.slice(1);file=path.normalize(file);if(file.includes('..')){res.writeHead(403);return res.end();}const full=path.join(PUBLIC,file);fs.readFile(full,(e,d)=>{if(e){res.writeHead(404);return res.end('Not found')}const ext=path.extname(full);res.writeHead(200,{'Content-Type':ext==='.css'?'text/css':ext==='.js'?'text/javascript':'text/html'});res.end(d)});}catch(e){json(res,500,{error:e.message});}});
server.listen(PORT,'0.0.0.0',()=>{const ips=Object.values(os.networkInterfaces()).flat().filter(x=>x&&x.family==='IPv4'&&!x.internal).map(x=>x.address);console.log(`Recovery Jeopardy is ready\nHost: http://localhost:${PORT}\nPlayers: ${ips.map(ip=>`http://${ip}:${PORT}`).join(' or ')||'same computer only'}`);});
