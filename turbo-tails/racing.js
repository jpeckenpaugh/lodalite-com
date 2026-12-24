// Keep the first three track IDs stable for saved trophies.
const circuits=[
 {name:'Palm Bay',icon:'🏝️',rank:0,gate:0,feature:'Gentle turns',prop:'🌴',palette:['#0786ed','#b8faff','#329cad','#23cbdf','#8ad346','#a1e751']},
 {name:'Pine Ridge',icon:'🌲',rank:1,gate:25,feature:'Tight turns',prop:'🌲',palette:['#3868cf','#fffac8','#45788c','#70b754','#53963f','#62ac44']},
 {name:'Lava Peak',icon:'🌋',rank:2,gate:65,feature:'Hairpins',prop:'🪨',palette:['#501369','#ff9745','#622445','#e94c27','#733543','#854148']},
 {name:'Frost Lake',icon:'❄️',rank:0,gate:10,feature:'Slippery ice',prop:'⛄',palette:['#4764ba','#e4ffff','#83b5df','#50b9da','#ebfdff','#c8ecff'],hazard:'ice'},
 {name:'Dune Dash',icon:'🏜️',rank:1,gate:40,feature:'Deep sand',prop:'🌵',palette:['#f45a52','#fff6ab','#bb5633','#da843b','#ffbd55','#ffd888'],hazard:'sand'},
 {name:'Neon Nights',icon:'🌃',rank:2,gate:90,feature:'Electric traps',prop:'🛸',palette:['#090932','#cd39ce','#271653','#491688','#281254','#3b2074'],hazard:'zap'},
 {name:'Star Harbor',icon:'🌌',rank:2,gate:Infinity,feature:'Cosmic ice',prop:'🪐',palette:['#050720','#5374fd','#352761','#13b9c3','#374fa0','#5266c1'],hazard:'ice'}
]
function drift(r,steer,dt){
 const valid=r.v>40&&!r.air&&!r.slow&&!r.ice&&Math.abs(r.x)<.96
 if(!valid)r.charge=0
 if(!down('shift')){
  if(r.charge>=.45){
   r.boost=Math.max(r.boost,.65+r.charge)
   r.v=Math.max(r.v,100)
   r.drifts++
   flash('Drift boost!',1180)
  }
  r.charge=0
 }
 const sliding=valid&&down('shift')&&steer
 if(sliding&&steer*bend(r.z)>.12){
  const prev=r.charge
  r.charge=Math.min(1.4,r.charge+dt)
  if(prev<.45&&r.charge>=.45)tone(910)
 }
 r.turn+=(steer*(sliding?.63:.34)-r.turn)*Math.min(dt*9,1)
 const input=steer*(p.tire!==1&&['Rain','Storm','Snow'].includes(weather(r))?.82:1)*(sliding?.69:1)
 r.steer+=(input-r.steer)*Math.min(1,dt*(r.ice?2:sliding?8:45))
 return r.steer
}

function rivalStep(r,dt){
 for(const b of r.bots){
  if(b.z>=finish)continue
  const before=b.z
  for(const k of ['stun','boost','shield'])b[k]=Math.max(0,(b[k]||0)-dt)
  const pace=b.boss?69+boss*6+level*5:54+level*7+b.i*1.75+2*Math.sin(b.z/80+b.i)
  b.z+=dt*(b.stun?.12:b.boost?1.36:1)*pace*Math.min(1,r.time*.5)
  if(b.z>=finish)b.finishedAt=r.time-dt*(b.z-finish)/(b.z-before)
  b.x=.68*Math.sin(b.z/125+b.i*4)
  if(b.stun)continue
  if(r.course.some(o=>o.kind==='box'&&before<o.z&&o.z<=b.z&&Math.abs(o.x-b.x)<.235)){
   const roll=Math.random()
   if(roll<.38&&!r.incoming&&r.time>=r.nextBomb&&Math.abs(b.z-r.z)<250){
    // Lock the lane at launch so a late steering correction can evade the bomb.
    r.incoming={from:b.z,lane:r.x,age:0,delay:1.6-level*.2}
    r.nextBomb=r.time+8-level
    tone(240,.4)
   }else if(roll<.74)b.boost=1.7
   else b.shield=4
  }
 }
}
function resolveBomb(r,dt){
 const bomb=r.incoming
 if(!bomb)return
 bomb.age+=dt
 if(bomb.age<bomb.delay)return
 r.incoming=null
 if(r.air||Math.abs(r.x-bomb.lane)>.32*r.size){flash('Dodged!',950);return}
 if(r.armor||r.shield||r.size>1){if(!r.armor&&r.size<=1)r.shield=false;flash('Blocked!',720);return}
 burst(r.x,r.z,'#ff6925')
 r.lives--;r.v*=.42;r.slow=.85;r.boost=0;r.charge=0
 const lost=Math.min(2,r.cash)
 r.cash-=lost
 flash('Bomb hit!'+(lost?' −'+lost+' coins':''),110)
}
function raceIndicators(c,r,unit){
 c.save()
 c.textAlign='center';c.font='18px Turbo'
 if(r.charge){
  const ready=r.charge>=.45
  c.fillStyle='#101d40';c.fillRect(W/2-76,H*.62-22,152,32)
  c.fillStyle=ready?'#ffd333':'#60eaff'
  c.fillRect(W/2-76,H*.62+5,152*r.charge/1.4,5)
  c.fillText(ready?'Release drift!':'Drifting',W/2,H*.62)
  for(const side of [-1,1])for(let i=0;i<8;i++){
   const t=(r.time*4+i*.13)%1
   c.fillRect(W/2+side*unit*(.13+.08*t),H*.85+t*unit*.08,4,7)
  }
 }
 if(r.incoming){
  const b=r.incoming,progress=b.age/b.delay
  const target=W/2+(b.lane-r.x)*unit
  const guarded=r.shield||r.armor||r.size>1
  const safe=r.air||Math.abs(b.lane-r.x)>.32*r.size
  c.fillStyle='#101d40';c.fillRect(W/2-110,H*.39-22,220,33)
  c.fillStyle=safe||guarded?'#92ffbc':'#ffac70'
  c.fillText('💣 '+(safe?'Clear':guarded?'Shielded':'Change lanes!')+'  '+(b.delay-b.age).toFixed(1)+'s',W/2,H*.39)
  c.strokeStyle=c.fillStyle;c.lineWidth=4;c.beginPath()
  c.ellipse(target,H*.86,.32*unit*r.scale,.048*unit,0,0,Math.PI*2);c.stroke()
  c.font='34px sans-serif'
  c.fillText('💣',target,H*(.49+.34*progress)-Math.sin(progress*Math.PI)*60)
 }
 c.restore()
}
function scenery(c,r,horizon){
 if(track===5){
  for(let j=0;j<30;j++){
   const x=j*W/29,y=horizon*(.28+.58*Math.abs(Math.sin(j*3.62)))
   c.fillStyle='#17143b';c.fillRect(x,y,W/30,horizon-y)
   c.fillStyle=j%2?'#ff53f5':'#18ecff'
   for(let k=y+4;k<horizon;k+=12)c.fillRect(x+2,k,W/58,3)
  }
 }
 if(track===3||track===4){
  c.fillStyle=track===3?'#fff':'#ffcf82'
  for(let i=0;i<75;i++)c.fillRect((i*173+r.time*(track===3?25:240))%W,(i*79+r.time*48)%H,track===3?3:10,2)
 }
}
