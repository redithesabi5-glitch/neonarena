const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const ui = {
  overlay: document.getElementById('overlay'), upgrade: document.getElementById('upgradeOverlay'), gameover: document.getElementById('gameOverOverlay'),
  start: document.getElementById('startBtn'), restart: document.getElementById('restartBtn'), upgradeCards: document.getElementById('upgradeCards'),
  wave: document.getElementById('waveText'), score: document.getElementById('scoreText'), hp: document.getElementById('hpText'), shield: document.getElementById('shieldText'),
  hpFill: document.getElementById('hpFill'), shieldFill: document.getElementById('shieldFill'), waveFill: document.getElementById('waveFill'), combo: document.getElementById('comboText'), xp: document.getElementById('xpText'),
  finalScore: document.getElementById('finalScore'), finalWave: document.getElementById('finalWave'), finalCombo: document.getElementById('finalCombo'), toast: document.getElementById('toast'), reticle: document.getElementById('reticle')
};

let W=0,H=0,DPR=1,last=0,running=false,paused=false,gameOver=false,shake=0;
let mouse={x:0,y:0,down:false,active:false};
const keys={};
const input={moveX:0,moveY:0,aimX:0,aimY:0,aimActive:false,shoot:false};
let audio=null;

const state={
  score:0,wave:1,xp:0,combo:1,comboTimer:0,kills:0,spawnLeft:0,spawnTimer:0,waveTimer:0,
  player:null,enemies:[],bullets:[],enemyBullets:[],particles:[],pickups:[],texts:[],stars:[],boss:null,
  upgrades:{damage:1,fireRate:1,moveSpeed:1,maxHp:100,shieldMax:60,crit:0,dash:1,pulse:1,lifesteal:0},
  effects:{dashCd:0,pulseCd:0,shootCd:0,hurt:0},
};

const rand=(a,b)=>Math.random()*(b-a)+a;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const ang=(a,b)=>Math.atan2(b.y-a.y,b.x-a.x);
const fmt=n=>Math.floor(n).toString().padStart(6,'0');

function resize(){
  DPR=Math.min(devicePixelRatio||1,2); W=innerWidth; H=innerHeight; canvas.width=Math.floor(W*DPR); canvas.height=Math.floor(H*DPR); canvas.style.width=W+'px';canvas.style.height=H+'px';ctx.setTransform(DPR,0,0,DPR,0,0);
  if(state.player){state.player.x=clamp(state.player.x,28,W-28);state.player.y=clamp(state.player.y,28,H-28)}
  buildStars();
}
addEventListener('resize',resize); addEventListener('orientationchange',()=>setTimeout(resize,80));

function buildStars(){state.stars=Array.from({length:Math.max(90,Math.floor(W*H/10000))},()=>({x:Math.random()*W,y:Math.random()*H,z:Math.random()*1+.2,s:Math.random()*1.8+.2}));}

function sfx(kind){
  try{
    if(!audio) audio=new (window.AudioContext||window.webkitAudioContext)();
    const o=audio.createOscillator(), g=audio.createGain(); o.connect(g);g.connect(audio.destination);
    const t=audio.currentTime; const sets={shoot:[260,.045,'triangle'],hit:[80,.08,'square'],kill:[150,.1,'sawtooth'],dash:[90,.15,'sawtooth'],pulse:[55,.25,'sine'],upgrade:[520,.18,'triangle'],hurt:[70,.12,'sawtooth']}; const s=sets[kind]||sets.hit;
    o.type=s[2];o.frequency.setValueAtTime(s[0],t);o.frequency.exponentialRampToValueAtTime(Math.max(30,s[0]*1.8),t+s[1]);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.06,t+.01);g.gain.exponentialRampToValueAtTime(.0001,t+s[1]);o.start(t);o.stop(t+s[1]+.02);
  }catch(e){}
}

function reset(){
  state.score=0;state.wave=1;state.xp=0;state.combo=1;state.comboTimer=0;state.kills=0;state.spawnLeft=0;state.spawnTimer=.4;state.waveTimer=0;state.enemies=[];state.bullets=[];state.enemyBullets=[];state.particles=[];state.pickups=[];state.texts=[];state.boss=null;state.effects={dashCd:0,pulseCd:0,shootCd:0,hurt:0};
  state.upgrades={damage:1,fireRate:1,moveSpeed:1,maxHp:100,shieldMax:60,crit:0,dash:1,pulse:1,lifesteal:0};
  state.player={x:W/2,y:H/2,r:15,hp:100,shield:60,maxHp:100,shieldMax:60,angle:-Math.PI/2,energy:100,invuln:0,trail:[]};
  buildWave(); updateUI();
}

function buildWave(){
  state.spawnLeft=8+state.wave*4;state.spawnTimer=.6;state.waveTimer=0;state.xp=0;
  toast(`WAVE ${state.wave}`);
}

function nextWave(){
  state.wave++; state.combo=Math.min(state.combo+1,12); state.player.shield=Math.min(state.player.shieldMax,state.player.shield+18); state.player.hp=Math.min(state.player.maxHp,state.player.hp+8); showUpgrades();
}

function showUpgrades(){
  paused=true; ui.upgrade.classList.add('visible'); ui.upgradeCards.innerHTML='';
  const options=[
    {tag:'WEAPON',title:'OVERDRIVE',desc:'+18% ateş hızı. Daha kısa boşluklarla seri ateş.',apply:()=>{state.upgrades.fireRate*=1.18}},
    {tag:'WEAPON',title:'APEX CORE',desc:'+32% mermi hasarı. Kritik vuruşlar daha değerli.',apply:()=>{state.upgrades.damage*=1.32}},
    {tag:'MOBILITY',title:'PHASE DRIVE',desc:'+15% hareket hızı ve dash bekleme süresi azalır.',apply:()=>{state.upgrades.moveSpeed*=1.15;state.upgrades.dash*=1.2}},
    {tag:'DEFENSE',title:'REINFORCE',desc:'+25 max CORE ve anında iyileşme.',apply:()=>{state.upgrades.maxHp*=1.25;state.player.maxHp=state.upgrades.maxHp;state.player.hp=Math.min(state.player.maxHp,state.player.hp+30)}},
    {tag:'DEFENSE',title:'AETHER SHIELD',desc:'+20 SHIELD kapasitesi ve wave başında daha hızlı dolum.',apply:()=>{state.upgrades.shieldMax+=20;state.player.shieldMax=state.upgrades.shieldMax;state.player.shield=state.player.shieldMax}},
    {tag:'TACTIC',title:'NOVA PULSE',desc:'Q / PULSE daha güçlü ve daha kısa cooldown.',apply:()=>{state.upgrades.pulse*=1.35}},
    {tag:'TACTIC',title:'CRITICAL PATH',desc:'+10% kritik şansı. Kritik mermi 2× hasar verir.',apply:()=>{state.upgrades.crit+=.10}},
    {tag:'SUSTAIN',title:'REACTOR LEAK',desc:'Düşman düşürdüğünde küçük CORE iyileşmesi sağlar.',apply:()=>{state.upgrades.lifesteal+=2}},
  ];
  options.sort(()=>Math.random()-.5).slice(0,3).forEach((o)=>{
    const el=document.createElement('button');el.className='upgrade-card';el.innerHTML=`<div class="tag">${o.tag}</div><h3>${o.title}</h3><p>${o.desc}</p><span class="pick">SEÇ →</span>`;
    el.onclick=()=>{o.apply();ui.upgrade.classList.remove('visible');paused=false;buildWave();sfx('upgrade');};ui.upgradeCards.appendChild(el);
  });
}

function endGame(){running=false;gameOver=true;paused=false;ui.gameover.classList.add('visible');ui.finalScore.textContent=fmt(state.score);ui.finalWave.textContent=state.wave;ui.finalCombo.textContent='x'+state.combo;sfx('hurt');}

function spawnEnemy(type=null){
  const side=Math.floor(Math.random()*4), pad=48;let x,y;
  if(side===0){x=-pad;y=Math.random()*H}else if(side===1){x=W+pad;y=Math.random()*H}else if(side===2){x=Math.random()*W;y=-pad}else{x=Math.random()*W;y=H+pad}
  if(!type){const r=Math.random(); type=r<.12?'tank':r<.34?'rusher':r<.52?'sniper':'drone'; if(state.wave%5===0&&Math.random()<.05)type='carrier'}
  const base={drone:{r:13,hp:34+state.wave*5,speed:58+state.wave*2,rate:1.3,color:0},rusher:{r:11,hp:24+state.wave*3,speed:100+state.wave*3,rate:1.8,color:1},tank:{r:21,hp:150+state.wave*18,speed:28+state.wave,rate:2.1,color:2},sniper:{r:15,hp:56+state.wave*8,speed:42+state.wave,rate:2.8,color:3},carrier:{r:28,hp:420+state.wave*40,speed:22+state.wave*.5,rate:2.1,color:4}}[type];
  state.enemies.push({...base,type,x,y,maxHp:base.hp,shoot:rand(.8,2),phase:Math.random()*Math.PI*2,hit:0,dead:false});
}

function spawnBoss(){
  const x=W/2,y=-70;state.boss=true;state.enemies.push({type:'boss',x,y,r:42,hp:950+state.wave*140,maxHp:950+state.wave*140,speed:38,shoot:.9,phase:0,hit:0,color:5,dead:false});toast('ELITE SIGNAL // BOSS');
}

function firePlayer(){
  if(state.effects.shootCd>0)return; const p=state.player;
  const a=p.angle; const crit=Math.random()<state.upgrades.crit; const damage=(17+state.wave*.8)*state.upgrades.damage*(crit?2:1);
  state.bullets.push({x:p.x+Math.cos(a)*17,y:p.y+Math.sin(a)*17,vx:Math.cos(a)*760,vy:Math.sin(a)*760,r:3,life:1,damage,crit});
  state.effects.shootCd=.115/state.upgrades.fireRate; sparks(p.x+Math.cos(a)*17,p.y+Math.sin(a)*17,a,crit?'#ffffff':'#7ef9ff',3);sfx('shoot');
}
function fireEnemy(e,spread=0){
  const p=state.player; const a=ang(e,p)+spread; const speed=e.type==='boss'?270:220+(state.wave*3); const r=e.type==='boss'?5:3.5;
  state.enemyBullets.push({x:e.x+Math.cos(a)*e.r,y:e.y+Math.sin(a)*e.r,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed,r,life:5,damage:e.type==='tank'?16:e.type==='boss'?25:9});
}

function dash(){
  if(state.effects.dashCd>0||!state.player)return;let dx=input.moveX,dy=input.moveY;if(Math.hypot(dx,dy)<.1){dx=Math.cos(state.player.angle);dy=Math.sin(state.player.angle)}
  state.player.x=clamp(state.player.x+dx*125,28,W-28);state.player.y=clamp(state.player.y+dy*125,28,H-28);state.player.invuln=.38;state.effects.dashCd=1.35/state.upgrades.dash;for(let i=0;i<20;i++)sparks(state.player.x,state.player.y,Math.random()*Math.PI*2,'#7ef9ff',4);sfx('dash');shake=8;
}
function pulse(){
  if(state.effects.pulseCd>0||!state.player)return;state.effects.pulseCd=5/state.upgrades.pulse;const radius=170+state.upgrades.pulse*25;state.player.invuln=.24;
  state.enemies.forEach(e=>{const d=dist(e,state.player);if(d<radius){e.hp-=75*state.upgrades.pulse;e.hit=.2; const a=ang(state.player,e);e.x+=Math.cos(a)*25;e.y+=Math.sin(a)*25;}});
  for(let i=0;i<80;i++){const a=Math.random()*Math.PI*2;const r=Math.random()*radius;state.particles.push({x:state.player.x+Math.cos(a)*r,y:state.player.y+Math.sin(a)*r,vx:Math.cos(a)*rand(25,150),vy:Math.sin(a)*rand(25,150),life:.4,ttl:.4,size:rand(1,3),color:Math.random()<.5?'#ff4fd8':'#7ef9ff'})}sfx('pulse');shake=10;
}

function playerHurt(amount){
  if(state.player.invuln>0)return;let left=amount;if(state.player.shield>0){const s=Math.min(state.player.shield,left);state.player.shield-=s;left-=s}state.player.hp-=left;state.effects.hurt=.3;sfx('hurt');shake=7;if(state.player.hp<=0)endGame();}

function update(dt){
  if(!running||paused)return;
  const p=state.player; state.effects.dashCd=Math.max(0,state.effects.dashCd-dt);state.effects.pulseCd=Math.max(0,state.effects.pulseCd-dt);state.effects.shootCd=Math.max(0,state.effects.shootCd-dt);p.invuln=Math.max(0,p.invuln-dt);state.effects.hurt=Math.max(0,state.effects.hurt-dt);
  input.moveX=0;input.moveY=0;if(keys.w||keys.ArrowUp)input.moveY-=1;if(keys.s||keys.ArrowDown)input.moveY+=1;if(keys.a||keys.ArrowLeft)input.moveX-=1;if(keys.d||keys.ArrowRight)input.moveX+=1;
  if(input.jx!==undefined){input.moveX=Math.abs(input.jx)>Math.abs(input.moveX)?input.jx:input.moveX;input.moveY=Math.abs(input.jy)>Math.abs(input.moveY)?input.jy:input.moveY}
  const ml=Math.hypot(input.moveX,input.moveY);if(ml>1){input.moveX/=ml;input.moveY/=ml}
  const speed=210*state.upgrades.moveSpeed;p.x+=input.moveX*speed*dt;p.y+=input.moveY*speed*dt;p.x=clamp(p.x,24,W-24);p.y=clamp(p.y,24,H-24);
  if(mouse.active&&!('ontouchstart'in window)){p.angle=Math.atan2(mouse.y-p.y,mouse.x-p.x)}else if(input.aimActive){p.angle=Math.atan2(input.aimY,input.aimX)}
  const shooting=mouse.down||input.shoot;if(shooting)firePlayer();
  p.energy=Math.min(100,p.energy+15*dt); if(state.upgrades.shieldMax>0){p.shield=Math.min(p.shieldMax,p.shield+4.5*dt)}
  p.trail.push({x:p.x,y:p.y,life:.28});p.trail.forEach(t=>t.life-=dt);p.trail=p.trail.filter(t=>t.life>0);

  state.spawnTimer-=dt; if(state.spawnLeft>0&&state.spawnTimer<=0){spawnEnemy();state.spawnLeft--;state.spawnTimer=Math.max(.22,.7-state.wave*.018)}
  if(state.spawnLeft<=0&&state.enemies.length===0){nextWave();return}
  if(state.wave%5===0&&state.spawnLeft<2&&!state.boss){spawnBoss()}

  for(const e of state.enemies){
    if(e.dead)continue;e.hit=Math.max(0,e.hit-dt);e.phase+=dt*1.5;
    const a=ang(e,p); const d=dist(e,p); let sp=e.speed;
    if(e.type==='rusher'){e.x+=Math.cos(a)*sp*dt;e.y+=Math.sin(a)*sp*dt}
    else if(e.type==='sniper'){const desired=250;const dir=d<desired?-1:d>desired?1:0;e.x+=Math.cos(a)*sp*dir*dt;e.y+=Math.sin(a)*sp*dir*dt}
    else {const wob=Math.sin(e.phase)*.55;e.x+=Math.cos(a+wob)*sp*dt;e.y+=Math.sin(a+wob)*sp*dt}
    e.shoot-=dt;if(e.shoot<=0){if(e.type==='boss'){fireEnemy(e,-.16);fireEnemy(e,0);fireEnemy(e,.16);e.shoot=1.1}else{fireEnemy(e,e.type==='sniper'?.02:0);e.shoot=e.rate+Math.random()*.7}}
    if(d<e.r+p.r){playerHurt(e.type==='rusher'?19:e.type==='boss'?32:12);const push=ang(p,e);e.x+=Math.cos(push)*35;e.y+=Math.sin(push)*35}
  }

  for(const b of state.bullets){b.x+=b.vx*dt;b.y+=b.vy*dt;b.life-=dt;for(const e of state.enemies){if(e.dead)continue;if((b.x-e.x)**2+(b.y-e.y)**2<(b.r+e.r)**2){e.hp-=b.damage;e.hit=.12;b.life=0;sparks(b.x,b.y,Math.atan2(b.vy,b.vx),b.crit?'#fff':'#7ef9ff',b.crit?8:4);sfx('hit');if(e.hp<=0)killEnemy(e);break}}}
  state.bullets=state.bullets.filter(b=>b.life>0&&b.x>-30&&b.x<W+30&&b.y>-30&&b.y<H+30);
  for(const b of state.enemyBullets){b.x+=b.vx*dt;b.y+=b.vy*dt;b.life-=dt;if((b.x-p.x)**2+(b.y-p.y)**2<(b.r+p.r)**2){b.life=0;playerHurt(b.damage);sparks(p.x,p.y,Math.atan2(b.vy,b.vx),'#ff5b6e',6)}}state.enemyBullets=state.enemyBullets.filter(b=>b.life>0);
  for(const q of state.particles){q.x+=q.vx*dt;q.y+=q.vy*dt;q.vx*=Math.pow(.05,dt);q.vy*=Math.pow(.05,dt);q.life-=dt}state.particles=state.particles.filter(q=>q.life>0);
  for(const t of state.texts){t.y-=18*dt;t.life-=dt}state.texts=state.texts.filter(t=>t.life>0);
  state.comboTimer-=dt;if(state.comboTimer<=0)state.combo=1;
  shake*=Math.pow(.02,dt);updateUI();
}

function killEnemy(e){e.dead=true;state.kills++;state.score+=Math.floor((50+state.wave*8)*(1+state.combo*.12));state.combo=Math.min(20,state.combo+1);state.comboTimer=3;state.xp+=1/(8+state.wave*4);state.player.hp=Math.min(state.player.maxHp,state.player.hp+state.upgrades.lifesteal);for(let i=0;i<22;i++)sparks(e.x,e.y,Math.random()*Math.PI*2,e.type==='boss'?'#ff4fd8':'#7ef9ff',6);state.texts.push({x:e.x,y:e.y-18,text:'+'+Math.floor(50+state.wave*8),life:1.1});sfx('kill');if(e.type==='boss'){state.score+=1000;state.boss=false;toast('ELITE DOWN // +1000');}if(Math.random()<.14&&!['boss'].includes(e.type))state.pickups.push({x:e.x,y:e.y,r:7,type:Math.random()<.65?'energy':'repair',life:9});}

function sparks(x,y,a,color='#7ef9ff',count=5){for(let i=0;i<count;i++){const aa=a+rand(-1,1);const s=rand(40,220);state.particles.push({x,y,vx:Math.cos(aa)*s,vy:Math.sin(aa)*s,life:rand(.16,.45),ttl:.45,size:rand(1,3),color})}}

function draw(){
  ctx.save();const sx=(Math.random()-.5)*shake,sy=(Math.random()-.5)*shake;ctx.translate(sx,sy);ctx.clearRect(-20,-20,W+40,H+40);
  drawBackground();drawPickups();drawBullets();drawEnemies();drawPlayer();drawParticles();drawTexts();ctx.restore();
}
function drawBackground(){
  const g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,'#090c15');g.addColorStop(1,'#05070c');ctx.fillStyle=g;ctx.fillRect(-20,-20,W+40,H+40);
  const grid=42,off=(performance.now()*.02)%grid;ctx.lineWidth=1;ctx.strokeStyle='rgba(126,249,255,.055)';ctx.beginPath();for(let x=-grid+off;x<W+grid;x+=grid){ctx.moveTo(x,0);ctx.lineTo(x,H)}for(let y=-grid+off;y<H+grid;y+=grid){ctx.moveTo(0,y);ctx.lineTo(W,y)}ctx.stroke();
  for(const s of state.stars){ctx.fillStyle=`rgba(180,220,255,${.08+s.z*.16})`;ctx.fillRect(s.x,s.y,s.s,s.s)}
  ctx.strokeStyle='rgba(126,249,255,.13)';ctx.strokeRect(18,18,W-36,H-36);
}
function drawPlayer(){const p=state.player;if(!p)return;for(const t of p.trail){ctx.globalAlpha=Math.max(0,t.life/.28)*.16;ctx.fillStyle='#7ef9ff';ctx.beginPath();ctx.arc(t.x,t.y,16,0,Math.PI*2);ctx.fill()}ctx.globalAlpha=1;
  ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.angle);ctx.shadowBlur=18;ctx.shadowColor='#7ef9ff';ctx.fillStyle='#0e1723';ctx.strokeStyle='#7ef9ff';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(19,0);ctx.lineTo(-11,-12);ctx.lineTo(-4,0);ctx.lineTo(-11,12);ctx.closePath();ctx.fill();ctx.stroke();ctx.fillStyle='#dffcff';ctx.beginPath();ctx.arc(2,0,4,0,Math.PI*2);ctx.fill();ctx.restore();
  if(p.shield>1){ctx.strokeStyle='rgba(126,249,255,.35)';ctx.lineWidth=2;ctx.beginPath();ctx.arc(p.x,p.y,p.r+6+Math.sin(performance.now()*.01)*1.2,0,Math.PI*2);ctx.stroke()}
}
function enemyColor(e){return ['#7ef9ff','#ff4fd8','#b6ff62','#ffb35c','#c3a6ff','#ff5b6e'][e.color]||'#7ef9ff'}
function drawEnemies(){for(const e of state.enemies){if(e.dead)continue;const c=enemyColor(e);ctx.save();ctx.translate(e.x,e.y);ctx.rotate(e.phase*.4);ctx.shadowBlur=e.type==='boss'?30:12;ctx.shadowColor=c;ctx.strokeStyle=c;ctx.fillStyle='rgba(8,12,20,.9)';ctx.lineWidth=e.type==='boss'?3:2;
  ctx.beginPath();if(e.type==='tank'){ctx.rect(-e.r,-e.r,e.r*2,e.r*2)}else if(e.type==='sniper'){ctx.moveTo(e.r,0);ctx.lineTo(-e.r*.8,-e.r*.8);ctx.lineTo(-e.r*.8,e.r*.8);ctx.closePath()}else{const n=e.type==='boss'?8:6;for(let i=0;i<n;i++){const a=i*Math.PI*2/n;const rr=i%2?e.r*.72:e.r;const x=Math.cos(a)*rr,y=Math.sin(a)*rr;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)}ctx.closePath()}ctx.fill();ctx.stroke();ctx.restore();
  if(e.type!=='boss'){const w=e.r*2;ctx.fillStyle='rgba(255,255,255,.05)';ctx.fillRect(e.x-w/2,e.y-e.r-10,w,3);ctx.fillStyle=c;ctx.fillRect(e.x-w/2,e.y-e.r-10,w*clamp(e.hp/e.maxHp,0,1),3)}else{ctx.fillStyle='rgba(255,255,255,.08)';ctx.fillRect(e.x-50,e.y-e.r-14,100,5);ctx.fillStyle=c;ctx.fillRect(e.x-50,e.y-e.r-14,100*clamp(e.hp/e.maxHp,0,1),5)}
 }}
function drawBullets(){for(const b of state.bullets){ctx.strokeStyle=b.crit?'#fff':'#7ef9ff';ctx.shadowBlur=b.crit?18:10;ctx.shadowColor=b.crit?'#fff':'#7ef9ff';ctx.lineWidth=b.crit?3:2;ctx.beginPath();ctx.moveTo(b.x,b.y);ctx.lineTo(b.x-b.vx*.018,b.y-b.vy*.018);ctx.stroke()}for(const b of state.enemyBullets){ctx.strokeStyle='#ff5b6e';ctx.shadowBlur=12;ctx.shadowColor='#ff5b6e';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(b.x,b.y);ctx.lineTo(b.x-b.vx*.025,b.y-b.vy*.025);ctx.stroke()}}
function drawParticles(){for(const q of state.particles){ctx.globalAlpha=clamp(q.life/q.ttl,0,1);ctx.fillStyle=q.color;ctx.shadowBlur=7;ctx.shadowColor=q.color;ctx.beginPath();ctx.arc(q.x,q.y,q.size,0,Math.PI*2);ctx.fill()}ctx.globalAlpha=1;ctx.shadowBlur=0}
function drawPickups(){for(const q of state.pickups){q.life-=.016;ctx.save();ctx.translate(q.x,q.y);ctx.rotate(performance.now()*.001);ctx.strokeStyle=q.type==='repair'?'#b6ff62':'#7ef9ff';ctx.shadowBlur=12;ctx.shadowColor=ctx.strokeStyle;ctx.lineWidth=2;ctx.strokeRect(-6,-6,12,12);ctx.restore()}state.pickups=state.pickups.filter(q=>q.life>0);for(const q of state.pickups){if((q.x-state.player.x)**2+(q.y-state.player.y)**2<24**2){if(q.type==='repair')state.player.hp=Math.min(state.player.maxHp,state.player.hp+20);else state.player.energy=Math.min(100,state.player.energy+35);q.life=0;toast(q.type==='repair'?'CORE +20':'ENERGY +35')}}}
function drawTexts(){for(const t of state.texts){ctx.globalAlpha=t.life;ctx.font='800 12px Inter,system-ui';ctx.fillStyle='#dffcff';ctx.textAlign='center';ctx.fillText(t.text,t.x,t.y)}ctx.globalAlpha=1}

function updateUI(){const p=state.player;if(!p)return;ui.wave.textContent=state.wave;ui.score.textContent=fmt(state.score);ui.hp.textContent=`${Math.ceil(p.hp)} / ${Math.ceil(p.maxHp)}`;ui.shield.textContent=`${Math.ceil(p.shield)} / ${Math.ceil(p.shieldMax)}`;ui.hpFill.style.width=clamp(p.hp/p.maxHp*100,0,100)+'%';ui.shieldFill.style.width=clamp(p.shield/p.shieldMax*100,0,100)+'%';ui.waveFill.style.width=clamp(state.xp*100,0,100)+'%';ui.combo.textContent='x'+state.combo;ui.xp.textContent=Math.floor(clamp(state.xp*100,0,100))+'%';}
let toastTimer=0;function toast(msg){ui.toast.textContent=msg;ui.toast.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>ui.toast.classList.remove('show'),900)}

function setPointer(x,y){mouse.x=x;mouse.y=y;mouse.active=true;ui.reticle.style.left=x+'px';ui.reticle.style.top=y+'px';ui.reticle.style.opacity='1'}
addEventListener('mousemove',e=>setPointer(e.clientX,e.clientY));addEventListener('mousedown',e=>{if(e.button===0)mouse.down=true});addEventListener('mouseup',()=>mouse.down=false);
addEventListener('keydown',e=>{keys[e.key]=true;if([' ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))e.preventDefault();if(e.key===' ')dash();if(e.key.toLowerCase()==='q')pulse();if(e.key==='Enter'&&!running&&!gameOver)startGame()});addEventListener('keyup',e=>keys[e.key]=false);

function bindStick(id,which){const el=document.getElementById(id),stick=el.querySelector('.stick');let active=false,cx=0,cy=0;
 const center=()=>{const r=el.getBoundingClientRect();cx=r.left+r.width/2;cy=r.top+r.height/2};
 const move=(x,y)=>{const dx=x-cx,dy=y-cy,len=Math.hypot(dx,dy),max=44,nx=clamp(dx/max,-1,1),ny=clamp(dy/max,-1,1);stick.style.transform=`translate(${nx*44}px,${ny*44}px)`;if(which==='move'){input.jx=nx;input.jy=ny}else{input.aimActive=true;input.aimX=dx;input.aimY=dy;input.shoot=len>.15;state.player.angle=Math.atan2(dy,dx)}};
 const end=()=>{active=false;stick.style.transform='translate(0,0)';if(which==='move'){input.jx=0;input.jy=0}else{input.shoot=false;input.aimActive=false}};
 el.addEventListener('pointerdown',e=>{active=true;center();el.setPointerCapture(e.pointerId);move(e.clientX,e.clientY)});el.addEventListener('pointermove',e=>{if(active)move(e.clientX,e.clientY)});el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);
}
bindStick('joystickLeft','move');bindStick('joystickRight','aim');
document.getElementById('dashButton').addEventListener('pointerdown',e=>{e.preventDefault();dash()});document.getElementById('pulseButton').addEventListener('pointerdown',e=>{e.preventDefault();pulse()});

function startGame(){ui.overlay.classList.remove('visible');ui.gameover.classList.remove('visible');ui.upgrade.classList.remove('visible');reset();running=true;gameOver=false;paused=false;last=performance.now();requestAnimationFrame(loop);}
ui.start.onclick=startGame;ui.restart.onclick=startGame;

function loop(t){const dt=Math.min(.033,(t-last)/1000);last=t;update(dt);draw();if(running)requestAnimationFrame(loop)}
resize();reset();
