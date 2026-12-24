const main=document.querySelector('main'), header=document.querySelector('header'), canvas=document.querySelector('canvas'), ctx=canvas.getContext('2d')
const icons={
 coin:'<circle cx="16" cy="16" r="14" fill="#ffb300" stroke="#fc7804" stroke-width="2"/><circle cx="16" cy="15" r="11" fill="#ffcf18" stroke="#fff581" stroke-width="3"/><path d="M16 9v12" stroke="#e48500" stroke-width="5"/>',
 star:'<path fill="#ffdc22" stroke="#ff9312" stroke-width="2" d="M16 2l5 9 10 1-7 8 1 10-9-5-9 5 1-10-7-8 10-1z"/>',
 flag:'<g transform="rotate(12 16 16)"><path d="M6 31V4h22v16H6" fill="white" stroke="currentColor" stroke-width="3"/><path fill="currentColor" d="M6 4h6v5H6zm11 0h6v5h-6zm-5 5h5v6h-5zm11 0h5v6h-5zM6 15h6v5H6zm11 0h6v5h-6z"/></g>',
 cup:'<path fill="#ffbc12" stroke="currentColor" stroke-width="2.4" d="M9 7H2q0 12 12 11v7H9v4h14v-4h-5v-7Q30 19 30 7h-7M8 4h16q0 16-8 16T8 4z"/>',
 car:'<path fill="#ff5949" stroke="currentColor" stroke-width="2.6" d="M3 24V14l4-8h18l4 8v10H3zM4 14h24M8 25v3m16-3v3"/><path fill="white" d="M9 8h14l2 5H7zM6 17h5v4H6zm15 0h5v4h-5z"/>',
 sound:'<path fill="currentColor" d="M2 11h6l9-7v24l-9-7H2z"/><path fill="none" stroke="currentColor" stroke-width="3" d="M21 10q6 6 0 12M25 6q10 10 0 20"/>',
 mute:'<path fill="currentColor" d="M2 11h6l9-7v24l-9-7H2z"/><path stroke="currentColor" stroke-width="3" d="M20 11l10 10m0-10L20 21"/>'
}
const icon=k=>'<svg viewBox="0 0 32 32" aria-hidden="true">'+icons[k]+'</svg>'
const coin=icon('coin'),star=icon('star'),spacer='<div style="flex:1"></div>'
const racers=['🦊 Finn','🐼 Pip','🐯 Taz','🐸 Moss','🐻 Bruno','🐺 Luna']
const cars=['Comet','Bolt','Viper','Boulder','Dart','Rocket','Crusher','Thunder','Mariner','Nova'],colors=['#fa3535','#0cbfe9','#9b53ee','#fbb024','#10ba8b','#f15ea2','#bc632b','#5873ce','#33dfd6','#ffd02d']
const prices=[0,35,80,55,65,110,Infinity,Infinity,Infinity,Infinity],tracks=circuits.map(t=>t.name),tiers=circuits.map(t=>['Bronze','Silver','Gold'][t.rank]),medals=['🥇','🥈','🥉'],levels=['Easy','Normal','Expert'],gates=circuits.map(t=>t.gate),limits=[0,15,50]
const key='turbo-tails-v1'
let p={visited:[],chests:[],bossWins:[],records:{},champions:{},tire:0,suspension:0,spoiler:0,glow:0,decal:0,motor:0,parts:[],wheels:0,wings:1,paint:0,trail:0,cash:0,total:0,points:0,owned:[true,false,false],car:0,racer:0,engine:0,grip:0,cups:{},sound:true}
try{Object.assign(p,JSON.parse(localStorage.getItem(key)))}catch{}
let track=0,level=0,page='home',audio,saveFailed=false
function save(){try{localStorage.setItem(key,JSON.stringify(p))}catch{saveFailed=true}}
function tone(f=600,d=.1){
 if(!p.sound||!window.AudioContext)return
 audio??=new AudioContext()
 const o=audio.createOscillator(),g=audio.createGain()
 o.frequency.value=f;g.gain.value=.07;g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+d)
 o.connect(g).connect(audio.destination);o.start();o.stop(audio.currentTime+d)
}
const btn=(label,action,cls='',disabled=false,title='')=>`<button class="${cls}" onclick="${action}" ${disabled?'disabled':''} ${title?'aria-label="'+title+'"':''}>${label}</button>`
const go=(name,text,cls)=>btn(text,"show('"+name+"')",cls)
const chip=text=>'<span class="chip">'+text+'</span>'
function bar(){
 header.innerHTML=(page==='home'?btn('?', "show('help')",'round',false,'How to play'):go('home','‹ Back'))+spacer+chip(star+p.points)+chip(coin+p.cash)+btn(icon(p.sound?'sound':'mute'),'p.sound=!p.sound;save();bar();tone()','round',false,'Toggle sound')
}
function choices(list,selected,action,details,locks=[]){
 return '<div class="row">'+list.map((name,i)=>{
 const locked=locks[i]===Infinity?!accessible(i):p.total<locks[i]
 return btn(name+'<small>'+(locked?(locks[i]===Infinity?'🔒 Beat both bosses':'🔒 '+locks[i]+' lifetime coins'):details(i))+'</small>',action+'='+i+';show(page)','card '+(selected===i?'selected':''),locked)
 }).join('')+'</div>'
}
function setup(){
 const fixed=mode==='boss'||mode==='cup'
 return '<h1>'+(mode==='quick'?'Race setup':eventTitle())+'</h1>'+go('events','Change mode')+'<p>'+eventInfo()+'</p>'+(fixed?'<h2>'+tracks[track]+'</h2>':mode==='arena'?'':'<div class="tracks">'+choices(circuits.map((t,i)=>i===6&&!accessible(i)?'???':'<span class="big">'+t.icon+'</span>'+t.name),track,'track',i=>tiers[i]+' • '+circuits[i].feature,gates)+'</div>')+
 (mode==='cup'&&p.series.round?'<p>'+levels[level]+'</p>':'<h2>Difficulty</h2>'+choices(levels,level,'level',i=>['Relaxed','Competitive','Fastest'][i],limits))+
 '<p>'+coin+' '+p.total+' lifetime coins'+(mode==='arena'?'':' · Q for '+powers[p.racer])+'</p><div class="row">'+go('garage',racers[p.racer]+' • '+cars[p.car]+' ✎')+btn(icon('flag')+' Start race','start()','yellow action')+'</div>'
}
function buy(i){
 if(!p.owned[i]){
 if(p.cash<prices[i])return
 p.cash-=prices[i];p.owned[i]=true
 }
 p.car=i;show('garage')
}
function upgrade(k){
 let cost=15*(p[k]+1)
 if(p[k]>=3||p.cash<cost)return
 p.cash-=cost;p[k]++;show('garage')
}
let category='car'
const catalog={
 car:['Karts',cars,prices,['Balanced','+5% speed','+8% speed','Off-road truck','+12% steering','+10% speed','Quake prize','Storm prize','Coast Cup','World Cup']],
 wheels:['Wheels',['Classic','Monster XL','Neon rims'],[0,24,32]],
 wings:['Wings',['Folded','Sky fins','Solar wings'],[0,0,40]],
 paint:['Paint',['Factory','Bubblegum','Mint','Sunset','Indigo'],[0,12,12,12,12]],
 tire:['Tires',['Road','Rain','Rally'],[0,20,30],['Standard','Wet grip','Off-road grip']],
 suspension:['Springs',['Stock','Sport','Long travel'],[0,30,35],['Balanced','+8% steering','Longer jumps']],
 spoiler:['Spoiler',['Standard','Aero','Downforce'],[0,24,36],['Balanced','+3% speed','Less slide']],
 glow:['Glow',['Off','Aqua','Violet'],[0,10,14]],
 decal:['Decals',['Plain','Bolt','Heart','Star'],[0,8,8,Infinity]],
 motor:['Engine',['Classic','Turbo','V8'],[0,35,45],['Stock','Quick launch','+4% speed']],
 trail:['Exhaust',['Ice','Flame','Plasma'],[0,18,28]]
}
function equip(i){
 if(category==='car')return buy(i)
 const cost=catalog[category][2][i],id=category+i
 if(!p.parts.includes(id)){
  if(p.cash<cost)return
  p.cash-=cost;p.parts.push(id)
 }
 p[category]=i;show('garage')
}
function garage(){
 const [,names,costs,stats]=catalog[category]
 const tabs=Object.entries(catalog).map(([id,[title]])=>btn(title,"category='"+id+"';show('garage')",id===category?'selected':'')).join('')
 const cards=names.map((n,i)=>{
  const owned=category==='car'?p.owned[i]:!costs[i]||p.parts.includes(category+i)
  const selected=p[category]===i
  const label=!owned&&costs[i]===Infinity?(category==='car'?'Win event':'Daily prize'):owned?(selected?'Equipped':'Equip'):'Buy '+coin+costs[i]
  return btn('<canvas-preview id="car'+i+'"></canvas-preview>'+n+(stats?'<small>'+stats[i]+'</small>':'')+'<span class="price">'+label+'</span>','equip('+i+')','card '+(selected?'selected':''),!owned&&p.cash<costs[i])
 }).join('')
 return '<h1>Garage</h1><div class="drivers">'+racers.map((n,i)=>btn(n+'<small>'+powers[i]+'</small>',"p.racer="+i+";show('garage')",'card '+(i===p.racer?'selected':''),i>=4&&!p.bossWins.includes(i-4))).join('')+'</div>'+
 '<div class="tabs">'+tabs+'</div><div class="inventory">'+cards+'</div>'+
 '<p>'+ (category==='car'?'Choose a kart. Your upgrades apply to every model.':category==='wings'?'Wings open automatically on jumps and flights.':category==='motor'?'Engine choice changes acceleration or speed and boost sound.':stats?'Performance parts fit every kart.':'Cosmetic parts fit every kart.')+'</p>'+
 '<div class="row">'+['engine','grip'].map((k,i)=>btn(['Speed','Handling'][i]+' '+p[k]+'/3'+(p[k]===3?' MAX':coin+15*(1+p[k])),"upgrade('"+k+"')",'',p[k]===3||p.cash<15*(1+p[k]))).join('')+'</div>'+go('setup','Race setup ›','action yellow')
}
function previews(){
 catalog[category][1].forEach((_,i)=>{
  const gear={...p,[category]:i}
  const c=document.createElement('canvas')
  c.width=340;c.height=180
  const flying=category==='wings'
  document.querySelector('#car'+i).append(c)
  kart(c.getContext('2d'),170,147,flying?1.37:1.46,gear.car,p.racer,.23,flying?6:0,category==='trail',gear,true)
 })
}
function trophies(){
 return '<h1>Trophy case</h1>'+series.map((s,i)=>(p.champions[i]?'🏆 ':'🔒 ')+s.name).join(' · ')+'<p>'+Object.keys(p.cups).length+' / '+tracks.length*levels.length+' podiums • Best finish per difficulty</p>'+tracks.map((n,i)=>'<div class="panel">'+(i===6&&!accessible(i)?'???':n)+' · '+tiers[i]+'<div class="row">'+levels.map((l,j)=>'<div style="flex:1"><div class="big">'+(medals[p.cups[i+'-'+j]-1]||'<span style="opacity:.22">🏆</span>')+'</div>'+l+'</div>').join('')+'</div></div>').join('')+go('setup','Race now','yellow')
}
function show(name){
 if(name!=='adventure')retireCupPending=false
 if(name==='home'){mode='quick';if(!accessible(track))track=0}
 if(name==='events'||name==='adventure'||name==='trophies'||(name==='garage'&&page==='results'))mode='quick'
 page=name;document.body.dataset.screen=page;clearRemoteInput();save();bar();tone()
 canvas.style.display='none';header.style.display='flex'
 if(name==='home'){
 main.innerHTML='<div class="home"><h1 class="logo"><b>TURBO</b> <b>TAILS</b></h1>'+go('setup',icon('flag')+' RACE NOW &nbsp;›','yellow')+'<div class="row">'+go('garage',icon('car')+' Garage')+go('trophies',icon('cup')+' Trophies')+'</div><div class="row extras">'+go('adventure','🗺 Adventure')+go('events','Modes')+'</div></div>'
 }else{
 let html=({setup,garage,trophies,results,adventure,events,challenges,help:()=>`<h1>How to play</h1><div class="panel"><p>Use arrow keys or WASD to drive and brake. On touchscreens, hold the on-screen controls.</p><p>Hold Shift or Drift while steering into a bend at speed. Release when the sparks turn gold for a boost. Press Q or tap your special every 16 seconds. Finn dashes, Pip blocks damage, Taz stuns rivals and Moss leaps. Press Space for a boost. It recharges in 6 seconds. Press P or Esc to pause.</p><p>Drive through ? boxes. Press E or tap the item to fire a bomb at the next rival (behind you when leading), use a golden mushroom for super speed, or block one hazard with a shield.</p><p>Magnets grab coins in every lane for 7 seconds. Coin bags add 8 coins. Pulse stuns all rivals. Red mushrooms make you giant and block bombs and hazards for 7 seconds. Blue mushrooms make you mini for 7 seconds, with sharper steering and a smaller target.</p><p>Blue arrows launch you into flight. Green arrows boost speed. Take orange ramps to clear water. Water and oil slow you down and cost 2 or 3 race coins. Ice reduces steering response, sand slows you down and electric traps cancel boosts. Dodge rival bombs by changing lanes, flying or using a shield. Follow your gold dot on the map.</p><p>Race two laps. Stay on the road and collect coins. Finish to bank them plus up to 15 bonus coins and 100 points for first place.</p><p>Boost through striped barriers or steer through glowing side tunnels to skip a stretch of road. Rain and snow reduce grip. Visit Adventure to claim treasure, challenge bosses and enter cups. Spend coins in the garage. Lifetime earnings unlock tracks and difficulty settings. Your best podium finish for each combination goes in the trophy case.</p></div>`+go('setup','Race now','yellow')})[name]()
 main.innerHTML='<div class="overlay"><section>'+html+'</section></div>'
 if(name==='garage')previews()
 if(name==='results')presentFinish(race)
 }
 if(saveFailed)main.insertAdjacentHTML('beforeend','<small style="position:fixed;bottom:0;background:#123">Storage unavailable • progress lasts this session only</small>')
 window.scrollTo(0,0)
}
let race,keys={},last,frameId,paused,W,H
const lapLength=1600,finish=2*lapLength
// Remote controller seam (Lodalite phone controller). Remote keys are kept
// separate from keyboard/touch `keys` so releases cannot clobber other sources.
const remoteKeys=Object.create(null),remoteLatch=Object.create(null)
const REMOTE_KEY_MAP={up:'w',down:'s',left:'a',right:'d',boost:' ',drift:'shift'}
function down(k){return Boolean(keys[k]||remoteKeys[k]||remoteLatch[k])}
function setRemoteInput(state={}){
 if(!state||typeof state!=='object')return false
 for(const [prop,k] of Object.entries(REMOTE_KEY_MAP)){
  const next=Boolean(state[prop])
  if(next&&!remoteKeys[k])remoteLatch[k]=true
  remoteKeys[k]=next
 }
 return true
}
function clearRemoteLatches(){for(const k of Object.keys(remoteLatch))remoteLatch[k]=false}
function clearRemoteInput(){for(const k of Object.keys(remoteKeys))remoteKeys[k]=false;clearRemoteLatches()}
function gameSnapshot(){
 const r=race
 return {
  page,mode,track,level,paused:Boolean(paused),raceActive:page==='race',
  race:r?{
   time:r.time,speed:Math.round((r.v||0)*2),v:r.v||0,lap:1+Math.floor((r.z||0)/lapLength),z:r.z||0,
   x:r.x||0,place:r.place??null,cash:r.cash||0,item:r.item||null,boost:r.boost||0,cool:r.cool||0,
   special:r.special||0,charge:r.charge||0,lives:r.lives??3,finish,settled:Boolean(r.settled),
   hero:r.hero?{x:r.hero.x,y:r.hero.y,hp:r.hero.hp}:null,timeNegative:r.time<0
  }:null,
  cinematic:Boolean(main.querySelector('.cinematic')),
  headerVisible:Boolean(header&&header.style.display!=='none'),
  canvasVisible:Boolean(canvas&&canvas.style.display!=='none'),
  trackName:circuits[track]?.name||null,
  points:p.points,cashTotal:p.cash,
  series:p.series?{...p.series,scores:[...p.series.scores]}:null,
  retireConfirmOpen:Boolean(p.series&&retireCupPending),
  remoteKeys:{...remoteKeys}
 }
}
function start(){
 cancelAnimationFrame(frameId)
 page='race';document.body.dataset.screen=page;header.style.display='none';canvas.style.display='block'
 keys={};paused=false;clearRemoteInput()
 race={charge:0,steer:0,nextBomb:0,ice:0,time:-3,z:0,x:0,v:0,cash:0,cool:0,boost:0,place:6,magnet:0,pulse:0,duration:1.1,air:0,slow:0,turn:0,course:course(),bits:[],bombs:[],
 bots:Array.from({length:5},(_,i)=>({z:8+i*6,x:.68*Math.sin((8+i*6)/125+i*4),i})),
 coins:Array.from({length:78},(_,i)=>({z:60+i*40,x:.58*Math.sin(Math.floor(i/3)*2.3+track)}))}
 initEvent(race);hud();tone();last=performance.now();frameId=requestAnimationFrame(frame)
}
function hud(){
 main.innerHTML='<div class="hud"><span class="chip" id="rank"></span><span class="chip" id="lap"></span><span class="chip" id="money"></span>'+spacer+btn('Ⅱ','pauseRace()','round',false,'Pause')+'</div><button id="item" onclick="useItem()"></button><button id="special" onclick="special()"></button><small id="weather"></small><div class="center"></div><div class="pad">'+['◀','▶','Drift','⚡','▼','▲'].map((v,i)=>'<button data-drive="'+['a','d','shift',' ','s','w'][i]+'" style="'+(i===2?'margin-left:auto':'')+'">'+v+'</button>').join('')+'</div>'
 if(mode==='trial'||mode==='coins')document.querySelector('#item').style.display='none'
 if(mode==='arena')for(const el of main.querySelectorAll('#item,#special,#weather,[data-drive=shift]'))el.remove()
 document.querySelectorAll('[data-drive]').forEach(b=>{
 b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);keys[b.dataset.drive]=true}
 b.onlostpointercapture=b.onpointercancel=()=>keys[b.dataset.drive]=false
 })
}
function pauseRace(){
 if(page!=='race')return
 paused=!paused;keys={}
 if(paused){
 clearRemoteInput()
 cancelAnimationFrame(frameId)
 main.innerHTML='<div class="overlay"><section><h1>Paused</h1><p>Quitting forfeits this race’s rewards.</p><div class="row">'+go('home','Quit race')+btn('Resume','pauseRace()','yellow')+'</div></section></div>'
 }else{hud();last=performance.now();frameId=requestAnimationFrame(frame)}
}
window.onblur=()=>{if(!paused)pauseRace()}
window.onkeydown=e=>{
 const scene=main.querySelector('.cinematic')
 if(scene&&['Escape','Enter',' '].includes(e.key)){e.preventDefault();scene.remove();return}
 if(page!=='race')return
 const k=e.key.toLowerCase()
 if((k==='escape'||k==='p')&&!e.repeat)pauseRace()
 if(k==='q'&&!e.repeat)special()
 if(k==='e'&&!e.repeat)useItem()
 if(k===' '||k.startsWith('arrow'))e.preventDefault()
 keys[k]=true
}
window.onkeyup=e=>keys[e.key.toLowerCase()]=false
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const ordinal=i=>i+(['','st','nd','rd'][i]||'th')
function bend(z){
 const a=z*Math.PI*2/lapLength
 return Math.sin(a*(3+track))*(.64+.22*circuits[track].rank)+.24*Math.sin(a*7)
}
function update(dt){
 if(page!=='race'||paused)return
 const r=race
 const old=r.time;r.time+=dt
 if(Math.ceil(old)!==Math.ceil(r.time)&&old<=0)tone(r.time>0?910:430)
 if(r.time<0)return
 if(mode==='arena'){arenaStep(r,dt);return}
 eventTick(r,dt)
 const gas=down('w')||down('arrowup'),brake=down('s')||down('arrowdown')
 const steer=Number(down('d')||down('arrowright'))-Number(down('a')||down('arrowleft'))
 r.cool=Math.max(0,r.cool-dt);r.boost=Math.max(0,r.boost-dt)
 if(down(' ')&&!r.cool){r.manual=true;r.cool=6;r.boost=1.35;tone([1100,1550,160][p.motor],.3)}
 r.ice=Math.max(0,r.ice-dt)
 const steering=drift(r,steer,dt)
 const off=(!r.air&&Math.abs(r.x)>.95)||r.slow
 const top=76*(1+[0,.05,.08,0,0,.10,.09,.1,.11,.12][p.car]+(p.motor===2?.04:0)+(p.spoiler===1?.03:0)+.035*p.engine)*(off?((p.car===3||p.tire===2)&&!r.slow?.82:.48):1)*(r.boost?1.46:1)
 r.v=clamp(r.v+dt*(brake?-70:gas||r.boost?(p.motor===1?48:36):-20),0,Math.max(top,r.v-dt*55))
 r.x=clamp(r.x+dt*(steering*(r.size<1?1.25:1)*(p.suspension===1?1.08:1)*(1.48+p.grip*.13)*(p.car===4?1.12:1)*Math.min(1,r.v/30)-bend(r.z)*(p.spoiler===2?.7:.86)*(r.v/76)**2),-1.34,1.34)
 const previous=r.z
 r.z+=dt*r.v
 rivalStep(r,dt)
 arcadeStep(r,dt,previous)
 resolveBomb(r,dt)
 if(r.z>=finish)r.finishedAt=r.time-dt*(r.z-finish)/(r.z-previous)
 r.place=1+r.bots.filter(b=>r.z>=finish?b.finishedAt<r.finishedAt:b.z>r.z).length
 for(const c of r.coins)if(!c.taken&&Math.abs(c.z-r.z)<4&&(r.magnet||Math.abs(c.x-r.x)<.23*Math.max(1,r.size))){
 c.taken=true;r.cash++;tone(1250)
 }
 if(eventOver(r))settle(r)
}
function frame(now){
 const dt=Math.min(.1,(now-last)/1000);last=now
 update(dt)
 if(page!=='race')return
 clearRemoteLatches()
 draw();frameId=requestAnimationFrame(frame)
}
function draw(){
 const r=race,c=ctx
 if(canvas.width!==innerWidth||canvas.height!==innerHeight){
 W=canvas.width=innerWidth;H=canvas.height=innerHeight
 }
 if(mode==='arena'){drawArena(c,r);return}
 const horizon=H*.32,unit=Math.min(W*.61,H*.86)
 const palette=circuits[track].palette
 const sky=c.createLinearGradient(0,0,0,horizon)
 sky.addColorStop(0,palette[0])
 sky.addColorStop(1,palette[1])
 c.fillStyle=sky;c.fillRect(0,0,W,H)
 function rect(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
 function circle(x,y,a,color){c.fillStyle=color;c.beginPath();c.arc(x,y,a,0,7);c.fill()}
 circle(.76*W,.16*H,H*.076,'#fff6be')
 for(let i=-1;i<12;i++){
 const x=W*(i*.1+.04*Math.sin(r.z/200)),y=horizon-H*(.05+.12*Math.sin(i*7)**2)
 c.fillStyle=palette[2]
 c.beginPath();c.moveTo(x-W*.16,horizon);c.lineTo(x,y);c.lineTo(x+W*.16,horizon);c.fill()
 }
 rect(0,horizon,W,H,palette[3])
 scenery(c,r,horizon)
 // Project distances onto the road and integrate curvature ahead of the kart.
 const line=[]
 let offset=0,slope=0
 for(let d=0;d<=410;d++){
 const t=34/(34+d),w=unit*t
 line.push({x:W/2+(offset-r.x)*w,y:horizon+H*.54*t,w})
 slope+=bend(r.z+d)*.00063;offset+=slope
 }
 function stripe(a,b,l,u,color){
 c.fillStyle=color;c.beginPath();c.moveTo(a.x+a.w*l,a.y+1);c.lineTo(a.x+a.w*u,a.y+1);c.lineTo(b.x+b.w*u,b.y);c.lineTo(b.x+b.w*l,b.y);c.fill()
 }
 const objects=[]
 for(let d=410;d>0;d--){
 const a=line[d-1],b=line[d],z=Math.floor(r.z+d),alt=z%16<8
 stripe(a,b,-1.65,1.65,alt?palette[4]:palette[5])
 stripe(a,b,-1.09,1.09,alt?'#fff':'#ee3842')
 stripe(a,b,-1,1,alt?'#525973':'#555c76')
 if(z%18<9)for(const v of [-.34,.34])stripe(a,b,v-.012,v+.012,'#f7f8ff99')
 if(z%lapLength<6)for(let j=0;j<20;j++)stripe(a,b,-1+j/10,-.9+j/10,(j+Math.floor(z%lapLength/3))%2?'white':'#141627')
 if(z%27===0)objects.push({d,tree:true,x:z%54?1.32:-1.32})
 }
 const near={x:W/2-r.x*unit*1.27,y:H+2,w:unit*1.27}
 stripe(near,line[0],-1.65,1.65,palette[4])
 stripe(near,line[0],-1.09,1.09,'white')
 stripe(near,line[0],-1,1,'#525973')
 for(const o of [...r.coins,...r.bots,...r.course,...r.bombs]){
 const d=Math.round(o.z-r.z)
 if(!o.taken&&d>=0&&d<410)objects.push({...o,d})
 }
 for(const o of objects.sort((a,b)=>b.d-a.d)){
 const {x,y,w}=line[o.d]
 const pull=r.magnet&&!o.kind&&!o.tree&&!o.target&&o.i===undefined?Math.max(0,1-o.d/62):0
 const left=x+w*(o.x+(r.x-o.x)*pull)
 if(o.kind||o.target)drawProp(c,o,left,y,w)
 else if(o.tree){
 c.font=w*.69+'px sans-serif';c.textAlign='center';c.fillText(circuits[track].prop,left,y)
 }else if(o.i!==undefined){
  if(o.shield)circle(left,y-w*.11,w*.18,"#67eaffaa")
  kart(c,left,y,w/(o.boss?280:420),o.boss?6+boss:(o.i+p.car+1)%6,o.boss?4+boss:(o.i+p.racer+1)%racers.length,o.stun?Math.sin(o.stun*22)*.6:.18*Math.cos(o.z/125+o.i*4),0,o.boost)
  if(o.stun){c.font=w*.09+'px sans-serif';c.fillText('💥',left,y-w*.23)}
 }
 else{
 circle(left,y-w*.12,w*.067,'#db7912');circle(left,y-w*.126,w*.061,'#fff26a');circle(left,y-w*.126,w*.047,'#ffb813')
 rect(left-w*.009,y-w*.158,w*.018,w*.066,'#fff793')
 }
 }
 atmosphere(c,r)
 const flying=r.air>0&&r.duration>2
 const lift=Math.sin(Math.PI*r.air/r.duration)*(flying?135:77)
 const py=H*.86
 if(r.shield||r.armor)circle(W/2,py-(lift+44*r.scale)*unit/330,unit*.22*r.scale,'#60f8ff88')
 if(r.pulse){
  c.beginPath();c.arc(W/2,py,unit*(.8-r.pulse),0,Math.PI*2)
  c.lineWidth=6;c.strokeStyle='#ff9dfa';c.stroke()
 }
 if(flying){
  for(const side of [-1,1]){
   const a=W/2+side*unit*.27
   const y=py-unit*(lift+40)/330
   c.beginPath();c.moveTo(a,y);c.lineTo(a+side*unit*.09,y+unit*.21)
   c.strokeStyle='#adfaffbb';c.lineWidth=4;c.stroke()
  }
 }
 kart(c,W/2,py,unit*r.scale/330,p.car,p.racer,r.turn,lift/r.scale,r.boost,p)
 if(r.magnet||flying){
  c.font='18px Turbo';c.fillStyle='white';c.textAlign='center'
  const label=[flying?'Flight '+r.air.toFixed(1)+'s':'',r.magnet?'Magnet '+Math.ceil(r.magnet)+'s':''].filter(Boolean).join(' • ')
  rect(W/2-92,H*.15-20,184,28,'#102046cc');c.fillStyle='white';c.fillText(label,W/2,H*.15)
 }
 for(const v of r.bits){
  const a=line[clamp(Math.round(v.z-r.z),0,410)]
  circle(a.x+(v.x+v.age*v.dx)*a.w,a.y-(.08+v.dy*v.age-v.age**2)*a.w,a.w*.014,v.color)
 }
 minimap(c,r)
 const button=document.querySelector('#item')
 button.disabled=!r.item
 if(button.dataset.slot!==String(r.item)){
  button.dataset.slot=String(r.item)
  const cap='<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="#fff5c4" stroke="#321940" stroke-width="2" d="M12 13h8l4 12Q16 32 8 25z"/><path fill="#ffaa00" stroke="#321940" stroke-width="2" d="M2 18C2-3 30-3 30 18Q16 23 2 18Z"/><path fill="#fffcd7" d="M16 4l2 6 5 1-5 2-2 5-2-5-5-2 5-1z"/></svg>'
  button.innerHTML=(r.item?['💣 Bomb',cap+' Gold cap','🛡 Shield','🧲 Magnet','💰 Coin bag','⚡ Pulse',cap.replace('#ffaa00','#ff4040')+' Giant',cap.replace('#ffaa00','#1da7ff')+' Mini'][items.indexOf(r.item)]:'?  Item')+'  [E]'
 }
 button.classList.toggle('yellow',!!r.item)
 if(r.until>r.time){
  c.textAlign='center';c.font='26px Turbo';c.fillStyle='#102046'
  c.fillText(r.message,W/2,H*.29+2);c.fillStyle='#fff'
  c.fillText(r.message,W/2,H*.29)
 }
 c.textAlign='center';c.font='21px Turbo';c.fillStyle='white'
 c.shadowColor='#081737';c.shadowBlur=5
 const touchPortrait=W<H&&matchMedia('(pointer:coarse)').matches
 if(touchPortrait)c.font='16px Turbo'
 c.fillText(Math.round(r.v*2)+' km/h   •   '+(r.cool?'Boost '+Math.ceil(r.cool)+'s':'⚡ Boost ready'),W/2,touchPortrait?H-76:H*.955)
 c.shadowBlur=0
 raceIndicators(c,r,unit)
 eventHud(r)
 document.querySelector('#lap').textContent='Lap '+(1+Math.floor(r.z/lapLength))+'/2'
 document.querySelector('#money').innerHTML=coin+r.cash
 document.querySelector('.center').textContent=r.time<0?Math.ceil(-r.time):r.time<.75?'GO!':''
}
window.turboTails={
 version:1,
 control:{
  getState:gameSnapshot,
  setRemoteInput,
  clearRemoteInput,
  special,
  useItem,
  pauseRace,
  start,
  show,
  isPaused:()=>Boolean(paused)
 }
}
show('home')
