// World coordinates increase downstream. The camera follows the boat.
const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
const panel = document.querySelector('section');
const start = document.querySelector('#start');
const score = document.querySelector('#score');
const loot = document.querySelector('#loot');
const pauseOverlay = document.querySelector('#pauseOverlay');
const resumeRun = document.querySelector('#resumeRun');
let width, height, scale, boatY;
let distance = 0, boatX = 0, velocity = 0, held = false, playing = false;
let paused = false, phase = 'ready', remoteSteer = null, localSteerMode = false;
let chests = 0, events = [], nextEvent = 230, eventCount = 0, cave = null;
let previous = performance.now();
const halfRiver = 132;
const center = d => 35 * Math.sin(d / 172) + 21 * Math.sin(d / 83);
const themes=[
  {name:'Willow Creek', start:0, land:'#477b4d', water:'#258588', foliage:'#598953'},
  {name:'Copper Canyon', start:1250, land:'#96573d', water:'#326c80', foliage:'#cd8252'},
  {name:'Moonlit Marsh', start:3000, land:'#333857', water:'#36536e', foliage:'#685c89'}
];
const themeAt=d=>themes.slice().reverse().find(theme=>d>=theme.start) || themes[0];
let shield=0, earned=0, trickPoints=0, air=0, rotation=0, notice='', noticeTime=0;
let startingSpeed=105, magnetTime=0;
const flipDuration=1.45;
const fullTurn=2*Math.PI;
const points=()=>Math.floor(distance/5)+trickPoints;
function awardCoins(n){
  const before=earned;
  earned+=n;wallet.coins+=n;saveWallet();
  if(Math.floor(earned/5)>Math.floor(before/5)) shield=8;
}
function resize() {
  width = canvas.clientWidth;
  height = canvas.clientHeight;
  scale = Math.min(width / 370, height / 570, 1.6);
  boatY = height / scale * .74;
  const ratio = Math.min(devicePixelRatio || 1, 2);
  canvas.width = width * ratio;
  canvas.height = height * ratio;
}
window.addEventListener('resize', resize);
resize();
function oval(x,y,rx,ry,color) {
  ctx.fillStyle=color; ctx.beginPath(); ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2); ctx.fill();
}
function polygon(points,color) {
  ctx.fillStyle=color; ctx.beginPath();
  points.forEach(([x,y],i)=>i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
  ctx.closePath(); ctx.fill();
}
function ribbon(radius,color) {
  const left=[], right=[];
  for(let y=-16;y<height/scale+20;y+=12){
    const x=center(distance+boatY-y);
    left.push([x-radius,y]); right.push([x+radius,y]);
  }
  polygon(left.concat(right.reverse()), color);
}
function scenery() {
  const theme=themeAt(distance);
  ctx.fillStyle=cave?'#233444':theme.land;
  ctx.fillRect(-width/scale/2,0,width/scale,height/scale);
  ribbon(halfRiver+8,cave?'#566878':'#c1b783');
  ribbon(halfRiver,cave?'#245c71':'#379d9a');
  ribbon(halfRiver-15,cave?'#194b62':theme.water);
  for(let i=Math.floor((distance+boatY-height/scale)/32)-1;i<(distance+boatY)/32+1;i++){
    const d=i*32, y=boatY+distance-d, x=center(d);
    for(let j=0;j<3;j++){
      const px=x+Math.sin(i*24+j*13)*113;
      oval(px,y+j*4,4+j,1,cave?'#73b8be':'#72c6b6');
    }
    for(const side of [-1,1]){
      for(let j=0;j<(width/scale/2+40)/54;j++){
        const tx=x+side*(151+j*54+12*Math.sin(i*19+j));
        oval(tx,y,24,18,cave?'#313f50':'#305e44');
        oval(tx-3,y-6,19,14,cave?'#42566a':theme.foliage);
      }
    }
  }
}
function spawn() {
  while(nextEvent<distance+boatY+60){
    const sequence=nextEvent<1250?['coin','magnet','fall','croc','coin','cave','tree']:['tree','magnet','fall','croc','cave','whirlpool','coin','fall','croc'];
    const type=sequence[eventCount++%sequence.length];
    const side=Math.random()<.5?-1:1;
    events.push({type,d:nextEvent,side,phase:Math.random()*6});
    if(type==='magnet'){
      events.push({type:'whirlpool',d:nextEvent+35,side});
      for(let i=1;i<=3;i++) events.push({type:'coin',d:nextEvent+48*i,side:-side});
    }
    nextEvent+=Math.max(205,265-nextEvent/45)+Math.random()*40;
  }
}
function geometry(e) {
  const bank=center(e.d);
  if(e.type==='fall') return bank;
  if(e.type==='magnet') return bank+e.side*38;
  if(e.type==='whirlpool') return bank+e.side*72;
  if(e.type==='coin') return bank+e.side*35;
  if(e.type==='croc') return bank+Math.sin(distance/85+e.phase)*65;
  return bank+e.side*(halfRiver-(e.type==='chest'?40:12));
}
function drawEvent(e) {
  const x=geometry(e), y=boatY+distance-e.d;
  ctx.save(); ctx.translate(x,y);
  if(e.type==='whirlpool'){
    oval(0,0,53,53,'#287879');
    ctx.rotate(distance/46);
    for(let arm=0;arm<3;arm++){
      ctx.rotate(fullTurn/3);
      ctx.beginPath();
      for(let r=4;r<=51;r+=2){
        const angle=r/15;
        ctx.lineTo(r*Math.cos(angle),r*Math.sin(angle));
      }
      ctx.strokeStyle='#83d7c9';ctx.lineWidth=2.5;ctx.stroke();
    }
    oval(0,0,10,10,'#103b49');
  } else if(e.type==='magnet'){
    ctx.strokeStyle='#ff7966';ctx.lineWidth=6;ctx.beginPath();
    ctx.moveTo(-8,-10);ctx.lineTo(-8,0);ctx.arc(0,0,8,Math.PI,0,true);ctx.lineTo(8,-10);ctx.stroke();
    ctx.fillStyle='#f9edce';ctx.fillRect(-11,-12,6,5);ctx.fillRect(5,-12,6,5);
  } else if(e.type==='fall'){
    ctx.fillStyle='#89e5df';ctx.fillRect(-halfRiver,-5,halfRiver*2,12);
    for(let i=-halfRiver;i<halfRiver;i+=11) oval(i,3,4,8+4*Math.cos(i),'#d1ffed');
    ctx.textAlign='center';ctx.font='bold 12px system-ui';ctx.fillStyle='#153e44';
    ctx.fillText('HOLD TO FLIP',0,5);
  } else if(e.type==='coin'){
    oval(0,0,9,10,'#976127');oval(0,-2,8,9,'#ffd06d');oval(0,-2,3,5,'#d79738');
  } else if(e.type==='croc'){
    polygon([[-8,10],[-15,30],[-3,20],[3,8]],'#304f36');
    oval(0,0,10,19,'#547443'); oval(0,-17,7,12,'#75904b');
    for(const side of [-1,1]){
      oval(side*9,4,6,3,'#476a3b'); oval(side*4,-15,2,2,'#ffe272');
    }
  } else if(e.type==='tree'){
    const fall=Math.max(0,Math.min(1,(180-(e.d-distance))/85));
    ctx.scale(-e.side,1); ctx.rotate(-1.45*(1-fall));
    ctx.fillStyle='#64482e'; ctx.fillRect(0,-5,84,11);
    oval(76,-2,16,11,'#486a39'); oval(64,-9,14,11,'#65884b');
  } else if(e.type==='cave'){
    oval(0,0,23,19,'#677473'); oval(0,2,17,14,'#173b4d');
    oval(0,7,14,5,'#79e4ec');
  } else {
    ctx.fillStyle='#ffc65c'; ctx.fillRect(-11,-8,22,16);
    ctx.fillStyle='#925029';ctx.fillRect(-8,-5,16,4);ctx.fillRect(-2,0,4,4);
  }
  ctx.restore();
}
function end(reason){
  playing=false; paused=false; phase='over'; held=false;
  if(remoteSteer!==null) remoteSteer=0;
  if(pauseOverlay) pauseOverlay.hidden=true;
  panel.hidden=false;
  document.querySelector('#message').textContent=reason+' · '+Math.floor(distance/5)+' m · '+points()+' points · '+earned+' coins · '+chests+' chests';
  start.textContent='Run again'; start.focus();
}
function pauseGame(){
  if(!playing || paused) return false;
  paused=true; phase='paused'; held=false;
  if(remoteSteer!==null) remoteSteer=0;
  if(pauseOverlay) pauseOverlay.hidden=false;
  return true;
}
function resumeGame(){
  if(!paused) return false;
  paused=false; phase='playing'; held=false;
  if(remoteSteer!==null) remoteSteer=0;
  previous=performance.now();
  if(pauseOverlay) pauseOverlay.hidden=true;
  return true;
}
function returnToTitle(){
  playing=false; paused=false; phase='ready'; held=false;
  if(remoteSteer!==null) remoteSteer=0;
  if(pauseOverlay) pauseOverlay.hidden=true;
  panel.hidden=false;
  start.textContent='Launch boat';
  document.querySelector('#message').textContent='Grab floating magnets near whirlpools. At waterfalls, hold to flip, release to freeze, and land upright.';
  distance=boatX=velocity=chests=eventCount=0; events=[]; nextEvent=230;
  earned=trickPoints=air=rotation=noticeTime=0; shield=0; cave=null; magnetTime=0;
  score.textContent='0 pts'; loot.textContent=wallet.coins+' coins';
  document.querySelector('#status').textContent='Willow Creek';
  return true;
}
function setRemoteSteer(value){
  localSteerMode=false;
  if(value===null || value===undefined){ remoteSteer=null; }
  else {
    const number=Number(value);
    remoteSteer=Number.isFinite(number)?Math.sign(number):0;
  }
  return remoteSteer;
}
function clearRemoteSteer(){ localSteerMode=false; remoteSteer=null; return remoteSteer; }
function update(dt){
  const steerRight=held || remoteSteer===1;
  const neutralSteer=!steerRight && !localSteerMode && remoteSteer===0;
  let speed=Math.min(200,startingSpeed+distance/30);
  magnetTime=Math.max(0,magnetTime-dt);
  let current=0;
  if(!air && !shield){
    for(const e of events){
      if(e.type!=='whirlpool') continue;
      const dx=geometry(e)-boatX, dy=e.d-distance;
      const radius=Math.hypot(dx,dy);
      if(radius<10) return end('Swallowed by a whirlpool');
      if(radius>=60) continue;
      const pull=(1-radius/60);
      current+=(dx+.38*dy)*135*pull/radius;
      speed*=1-.82*pull;
    }
  }
  shield=Math.max(0,shield-dt);noticeTime-=dt;
  if(air>0){
    if(steerRight) rotation+=Math.min(dt,air)*fullTurn;
    air=Math.max(0,air-dt);
    if(air===0){
      const clean=Math.cos(rotation)>=Math.cos(Math.PI/6);
      if(!clean && !shield) return end('Capsized on landing');
      const flips=clean?Math.round(rotation/fullTurn):0;
      trickPoints+=flips*50;
      notice=flips?'Flip landed +'+flips*50:clean?'Splashdown':'Shield saved your landing';
      noticeTime=2;
    }
  }
  const steering=Math.min(130,startingSpeed*.78+distance/28);
  velocity+=((air?0:neutralSteer?0:steerRight?steering:-steering)-velocity)*Math.min(1,dt*7);
  boatX+=(velocity+current)*dt; distance+=speed*dt;
  const offset=boatX-center(distance);
  if(Math.abs(offset)>halfRiver-6){
    if(distance>400 && shield===0) return end('Grounded on the bank');
    boatX=center(distance)+Math.sign(offset)*(halfRiver-7);
  }
  for(const e of events){
    if(e.used) continue;
    if(e.type==='coin' && magnetTime && Math.hypot(e.d-distance,geometry(e)-boatX)<110){
      e.used=true;awardCoins(1);continue;
    }
    if(Math.abs(e.d-distance)>17) continue;
    const delta=boatX-geometry(e);
    if(e.type==='coin' && Math.abs(delta)<(wallet.magnet?44:22)){e.used=true;awardCoins(1);}
    if(e.type==='magnet' && Math.abs(delta)<20){e.used=true;magnetTime=7;}
    if(e.type==='fall' && distance>=e.d){e.used=true;air=flipDuration;rotation=0;}
    if(!shield && e.type==='croc' && Math.abs(delta)<15) return end('Caught by a crocodile');
    if(!shield && e.type==='tree' && delta*e.side<10 && delta*e.side>-92) return end('Clipped a fallen tree');
    if(e.type==='cave' && Math.abs(delta)<22){
      e.used=true; cave=e.d+190;
      events.push({...e,type:'chest',d:e.d+105,used:false});
    }
    if(e.type==='chest' && Math.abs(delta)<21){e.used=true; chests++;awardCoins(5);}
  }
  if(cave && distance>cave) cave=null;
  events=events.filter(e=>e.d>distance-400);
  score.textContent=points()+' pts';loot.textContent=wallet.coins+' coins';
  const condition=air?(Math.cos(rotation)>=Math.cos(Math.PI/6)?'Upright · Release to land':'Flipping · Hold to level out'):shield?'Shield '+Math.ceil(shield)+'s':noticeTime>0?notice:(earned%5)+'/5 to shield';
  document.querySelector('#status').textContent=themeAt(distance).name+' · '+Math.floor(distance/5)+' m · '+condition+(magnetTime?' · Magnet '+Math.ceil(magnetTime)+'s':'');
}
function frame(now){
  spawn();
  if(playing && !paused) update(Math.min(.04,(now-previous)/1000));
  previous=now;
  ctx.setTransform(canvas.width/width*scale,0,0,canvas.height/height*scale,canvas.width/2,0);
  scenery(); events.filter(e=>!e.used).forEach(drawEvent);
  ctx.save();ctx.translate(boatX,boatY);if(air>0){
    const lift=Math.sin(Math.PI*air/flipDuration);
    oval(0,8,12,6,'#20555a');ctx.translate(0,-18*lift);ctx.scale(1+lift*.35,1+lift*.35);ctx.scale(1,Math.cos(rotation));
  }
  if(shield>0){ctx.strokeStyle='#a4ffff';ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,0,26,0,Math.PI*2);ctx.stroke();}
  ctx.rotate(velocity/600);
  if(!air) polygon([[-6,9],[-12,38],[0,27],[12,38],[6,9]],'#a3ded0');
  polygon([[0,-23],[10,-7],[9,13],[0,19],[-9,13],[-10,-7]],air && Math.cos(rotation)<0?'#713f2e':'#f2a95d');
  if(air && Math.cos(rotation)<0){
    polygon([[0,-19],[3,2],[0,15],[-3,2]],'#c08858');
  } else {
    oval(0,0,6,13,'#994d35');if(wallet.stripe){ctx.fillStyle='#ff6757';ctx.fillRect(-2,-18,4,30);} oval(0,1,5,6,'#f7dd9f');
  }
  ctx.restore(); requestAnimationFrame(frame);
}
function launchRun(){
  startingSpeed=Number(document.querySelector('#pace').value)||105;
  magnetTime=0;
  distance=boatX=velocity=chests=eventCount=0; events=[];nextEvent=230;
  earned=trickPoints=air=rotation=noticeTime=0;
  shield=wallet.flares>0?8:0;
  if(wallet.flares>0){wallet.flares--;saveWallet();}
  cave=null;held=false;paused=false;playing=true;phase='playing';panel.hidden=true;
  if(pauseOverlay) pauseOverlay.hidden=true;
  loot.textContent=wallet.coins+' coins';
  previous=performance.now();
  return true;
}
start.onclick=()=>{launchRun();};
if(resumeRun) resumeRun.onclick=()=>{resumeGame();};
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);if(playing&&!paused){localSteerMode=true;held=true;}};
window.onpointerup=window.onpointercancel=window.onblur=()=>{held=false;};
window.onkeydown=e=>{if(e.code==='Space' && playing && !paused){e.preventDefault();localSteerMode=true;held=true;}};
window.onkeyup=e=>{if(e.code==='Space') held=false;};
function getState(){
  return {
    state: phase,
    playing,
    paused,
    score: points(),
    distance: Math.floor(distance),
    distanceMeters: Math.floor(distance/5),
    coins: wallet.coins,
    earned,
    chests,
    shield,
    air,
    boatX,
    velocity,
    held,
    remoteSteer,
    localSteerMode,
    pace: startingSpeed,
    shopOpen: Boolean(document.querySelector('dialog')?.open),
    panelVisible: Boolean(panel && !panel.hidden),
    pauseVisible: Boolean(pauseOverlay && !pauseOverlay.hidden),
  };
}
window.riverRush = {
  version: 1,
  control: {
    getState,
    pause: pauseGame,
    resume: resumeGame,
    restart: launchRun,
    returnToTitle,
    setRemoteSteer,
    clearRemoteSteer,
  },
};
requestAnimationFrame(frame);

loot.textContent=wallet.coins+' coins';
