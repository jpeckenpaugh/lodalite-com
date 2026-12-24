// Kart coordinates are relative to the rear axle. Project the chassis and
// wheels separately so the far end swings into view as the driver turns.
function kart(c,x,y,s,i,r,yaw=.32,lift=0,thrust=false,gear={},portrait=false){
 c.save()
 c.translate(x,y)
 c.scale(s,s)
 function ellipse(x,y,w,h,color){
  c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);c.fillStyle=color;c.fill()
 }
 function poly(points,color){
  c.beginPath()
  for(const pt of points)c.lineTo(...pt)
  c.closePath();c.fillStyle=color;c.fill()
 }
 function finish(top,bottom,...tones){
  const g=c.createLinearGradient(0,top,0,bottom)
  tones.forEach((v,j)=>g.addColorStop(j/(tones.length-1),v))
  return g
 }
 if(gear.glow)ellipse(0,-9,71,20,gear.glow===1?'#31fffc':'#dc45ff')
 ellipse(0,-13,64,19,'#09163866')
 c.translate(0,-lift)
 c.rotate(.09*yaw)
 const paint=['', '#ff54b8','#15dbad','#ff991c','#5665ff'][gear.paint]||colors[i],dark='#111933',metal=finish(-25,-4,'#ffffff','#62778c','#182840','#8aa3bb')
 function wheel(a,b,w,h){
  if(gear.wheels===1||i===3){w*=1.26;h*=1.28;b-=h*.2}
  if(gear.wheels===2){w*=1.16;ellipse(a,b,w+3,h+2,'#52ffff')}
  ellipse(a,b,w+1,h+1,dark)
  c.beginPath();c.roundRect(a-w,b-h,w*2,2*h,w*.58)
  c.fillStyle=finish(b-h,b+h,'#202537','#596077','#242638','#090d19');c.fill()
  for(let j=-1;j<=1;j++)ellipse(a+j*w*.45,b,w*.055,h*.94,'#0e1426aa')
  const side=Math.sign(a)
  ellipse(a+side*w*.72,b+1,w*.42,h*.89,'#111323')
  ellipse(a+side*w*.76,b+1,w*.26,h*.62,gear.wheels===1?"#ffd94a":gear.wheels===2?"#34ffff":metal)
  ellipse(a+side*w*.78,b+1,w*.16,h*.44,paint)
 }
 if(lift&&gear.wings){
  for(const side of [-1,1]){
   c.save();c.scale(side,1)
   const solar=gear.wings===2
   const tip=solar?-92:-67
   poly([[16,-48],[117,tip],[93,-24],[35,-28]],dark)
   poly([[22,-46],[113,tip+3],[91,-27],[38,-31]],finish(tip,-28,'white',solar?'#ffdb47':'#50faff',solar?'#ff591e':'#325be3'))
   poly([[39,-44],[106,tip+7],[76,-39]],'#ffffffbd')
   poly([[96,-33],[118,tip],[115,-44]],paint)
   c.restore()
  }
 }
 if(i===4)c.scale(.83,1)
 if(i===5)ellipse(0,-31,65,31,finish(-65,0,'white',paint,dark))
 for(const side of [-1,1])wheel(42*side+68*yaw,-51,11,15)
 poly([[-39+70*yaw,-59],[39+70*yaw,-59],[46,-23],[31,-6],[-31,-6],[-46,-23]],dark)
 poly([[-36+70*yaw,-57],[36+70*yaw,-57],[41,-22],[-41,-22]],paint)
 ellipse(38*yaw,-49,31,15,dark)
 if(portrait){
  c.textAlign='center';c.font='49px sans-serif';c.fillText(racers[r].split(' ')[0],38*yaw,-46)
 }else{
  // Rear silhouettes follow the seat, with a slight lean into the turn.
  c.save()
  c.translate(38*yaw,-66)
  c.rotate(.18*yaw)
  const fox=r===0||r===5,tiger=r===2,frog=r===3
  const fur=finish(-20,19,...[
   ['#ffcc53','#ff821c','#b73b0b'],
   ['#ffffff','#f1f4ff','#9caeca'],
   ['#ffdd65','#ffa21e','#da540d'],
   ['#ccfa5c','#6bd138','#20834b'],['#f5ba7c','#a6592a','#6b3020'],['#eef6ff','#899db7','#39486c']
  ][r])
  for(const side of [-1,1]){
   c.save();c.scale(side,1)
   if(fox){
    poly([[5,-13],[24,-32],[23,1]],dark)
    poly([[8,-12],[22,-26],[21,0]],fur)
    poly([[15,-20],[24,-32],[23,-17]],'#452337')
   }else{
    ellipse(17,-14,10,11,dark)
    ellipse(17,-14,8.5,9.5,frog?fur:finish(-24,-6,'#4a5062',dark))
    if(tiger)ellipse(18,-16,4,4,'#fff1c7')
   }
   c.restore()
  }
  const h=frog?15:19
  ellipse(0,0,26,h+1.5,dark)
  ellipse(0,0,24.5,h,fur)
  if(fox){
   for(const side of [-1,1]){
    c.save();c.scale(side,1)
    poly([[7,17],[27,10],[23,8],[29,4],[20,1]],'#fff2cb')
    c.restore()
   }
   // Goggle strap and rear buckle.
   poly([[-24,-9],[0,-6],[24,-9],[25,-3],[0,1],[-25,-3]],'#103556')
   c.fillStyle='#35dfe1';c.fillRect(-5,-6,10,6)
   c.fillStyle=dark;c.fillRect(-3,-5,6,4)
  }
  if(tiger){
   for(const a of [-12,0,12]){
    const top=a?-16:-19
    poly([[a-4,top+1],[a,top],[a+4,top+1],[a*.7,a?-5:1]],dark)
   }
   for(const d of [-1,1])poly([[24*d,-4],[13*d,3],[24*d,1]],dark)
  }
  if(frog){
   ellipse(-9,-4,5,3,'#55b536')
   ellipse(-2,2,3,2,'#49ae36')
   ellipse(12,-7,3,2,'#84d93c')
  }
  ellipse(0,17,18,4,dark)
  ellipse(0,16,17,3,['#ff4134','#32c7ed','#f84439','#ffda46','#ffe469','#984aff'][r])
  c.restore()
 }
 for(const side of [-1,1])wheel(45*side,-21,16,21)
 poly([[-40,-32],[-31+26*yaw,-48],[31+26*yaw,-48],[40,-32],[33,-10],[-33,-10]],finish(-48,-10,'#fff',paint,paint,'#230f32'))
 poly([[-40,-32],[40,-32],[33,-9],[-33,-9]],finish(-32,-9,paint,'#30122f','#121524'))
 poly([[-5+26*yaw,-48],[5+26*yaw,-48],[7,-33],[-7,-33]],'#fff9db')
 for(const side of [-1,1]){
  const a=side*23
  ellipse(a,-25,13,6,dark);ellipse(a,-26,10,4,'#ff233a');ellipse(a,-27,8,1.6,'#ffefb0')
  ellipse(side*16,-12,10,8,metal);ellipse(side*16,-12,7,5,'#0b1123')
  if(thrust||gear.trail){
   const h=thrust?15+Math.random()*12:4
   poly([[side*16-7,-12],[side*16+7,-12],[side*16,h]],exhaust[gear.trail||0])
   ellipse(side*16,-8,5,9,'#fff')
  }
 }
 if(i===3){
  poly([[-36,-21],[36,-21],[36,-14],[-36,-14]],metal)
  for(const a of [-30,30])ellipse(a,-18,4,4,'#fffba1')
 }
 if(i===5)for(const a of [-1,1]){
  poly([[a*33,-26],[a*58,-74],[a*55,-28]],finish(-74,-26,'white',paint,dark))
 }
 if(i%3!==0||gear.spoiler){
  const w=gear.spoiler?50+gear.spoiler*6:i%3===1?45:52
  poly([[-w,-39],[-w+6,-47],[w-6,-47],[w,-39],[w,-35],[-w,-35]],finish(-47,-35,'white',paint,dark))
 }
 if(gear.decal){
  c.font='16px sans-serif';c.textAlign='center';c.fillText(['','⚡','❤️','⭐'][gear.decal],0,-19)
 }
 c.restore()
}

const exhaust=['#39d7ff','#ff611f','#ed50ff']
const items=['Bomb','Gold cap','Shield','Magnet','Coin bag','Pulse','Giant','Mini']
function course(){
 const objects=[]
 for(let lap=0;lap<2;lap++){
  const base=lap*lapLength
  for(let sector=0;sector<4;sector++){
   const z=base+sector*400
   const x=[0,-.45,.44,0][(sector+track)%4]
   for(const lane of [-.64,0,.64])objects.push({kind:'box',x:lane,z:z+90})
   objects.push({kind:'flight',x:x>0?-.52:.52,z:z+145},
                {kind:'speed',x:[0,.48,-.48,0][sector],z:z+351})
   objects.push({kind:'ramp',x,z:z+182},{kind:'water',x,z:z+222})
   if(track||sector%2)objects.push({kind:circuits[track].hazard||'oil',x:sector%2?-.38:.36,z:z+310})
  }
 }
 return objects
}
function flash(text,freq){
 race.message=text;race.until=race.time+1.25;tone(freq,.24)
}
function burst(x,z,color){
 for(let i=0;i<20;i++)race.bits.push({x,z,color,dx:Math.random()-.5,dy:.3+Math.random(),age:0})
}
function useItem(){
 const r=race
 if(page!=='race'||paused||!r.item)return
 if(!r.bots.length&&['Bomb','Pulse'].includes(r.item))r.item='Magnet'
 if(r.item==='Bomb'){
  let target=r.bots.filter(b=>b.z>=r.z&&b.z<finish).sort((a,b)=>a.z-b.z)[0]
  const backwards=!target
  if(backwards)target=r.bots.reduce((a,b)=>a.z>b.z?a:b)
  r.bombs.push({x:r.x,z:r.z,age:0,target,backwards})
  flash(backwards?'Rear bomb!':'Bomb away!',400)
 }else if(r.item==='Gold cap'){
  r.boost=Math.max(3,r.boost);r.v=Math.max(r.v,112)
  flash('Super speed!',1400)
 }else if(r.item==='Giant'||r.item==='Mini'){
  const giant=r.item==='Giant'
  r.size=giant?1.65:.56;r.sizeTime=7
  if(giant){r.ice=0;r.slow=0}
  burst(r.x,r.z,giant?'#ff6656':'#57e1ff')
  flash(giant?'Giant! Armored':'Mini! Nimble',giant?330:1350)
 }else if(r.item==='Magnet'){
  r.magnet+=7;flash('Coin magnet!',1150)
 }else if(r.item==='Coin bag'){
  r.cash+=8;burst(r.x,r.z,'#ffe246');flash('+8 coins!',1300)
 }else if(r.item==='Pulse'){
  for(const b of r.bots){if(b.shield)b.shield=0;else b.stun=1.2}
  r.pulse=.7;flash('Rivals stunned!',310)
 }else{
  r.shield=true;flash('Shield active',900)
 }
 r.item=null
}
function arcadeStep(r,dt,previous){
 r.magnet=Math.max(0,r.magnet-dt)
 r.pulse=Math.max(0,r.pulse-dt)
 r.air=Math.max(0,r.air-dt)
 r.slow=Math.max(0,r.slow-dt)
 for(const o of r.course){
  if(o.z<=previous||o.z>r.z||r.air)continue
  const dx=Math.abs(o.x-r.x)
  if(o.kind==='gate'||o.kind==='tunnel'){shortcut(r,o,dx);continue}
  if(o.kind==='box'){
   if(dx>.235||r.item)continue
   r.item=items[Math.floor(Math.random()*items.length)]
   flash(r.item+' ready',1000);burst(r.x,r.z,'#ffec61')
  }else if(o.kind==='flight'){
   if(dx>.29)continue
   r.air=r.duration=2.65;r.v=Math.max(86,r.v);r.slow=0
   flash('Take flight!',1050);burst(r.x,r.z,'#48dcff')
  }else if(o.kind==='speed'){
   if(dx>.29)continue
   r.boost=Math.max(r.boost,1.8);r.v=Math.max(r.v,115);r.slow=0
   flash('Speed boost!',1250);burst(r.x,r.z,'#69ff83')
  }else if(o.kind==='ramp'){
   if(dx>.31)continue
   r.air=r.duration=p.suspension===2?1.55:1.1;r.v=Math.max(r.v,64);flash('Air time!',800)
  }else{
   if(dx>(o.kind==='water'?.47:.29)*(r.size<1?.65:1))continue
   burst(r.x,r.z,o.kind==='water'?'#65edff':'#291f48')
   if(r.shield||r.armor||r.size>1){if(!r.armor&&r.size<=1)r.shield=false;flash('Blocked!',720);continue}
   r.lives--
   if(o.kind==='rock'){r.v*=.3;r.slow=1;flash('Rockfall!',160);continue}
   if(o.kind==='ice'){r.ice=1.65;flash('Ice! Reduced grip',230);continue}
   if(o.kind==='sand'){r.slow=1.4;r.v*=.55;flash('Deep sand!',170);continue}
   if(o.kind==='zap'){r.boost=0;r.cool=6;r.v*=.6;flash('Boost drained!',290);continue}
   const loss=Math.min(r.cash,o.kind==='water'?2:3)
   r.cash-=loss;r.v*=.48;r.slow=.65
   flash((o.kind==='water'?'Splash!':'Oil slick!')+(loss?' −'+loss+' coins':''),125)
  }
 }
 for(const b of r.bombs){
  b.age+=dt;b.z+=dt*(b.backwards?-125:195)
  const t=b.target
  b.x+=(t.x-b.x)*Math.min(1,dt*7)
  if(b.backwards?b.z<=t.z:b.z>=t.z){
   b.hit=true
   if(t.shield){t.shield=0;flash('Rival blocked!',280);continue}
   t.stun=1.65;burst(t.x,t.z,'#ff9930');flash('Direct hit!',150)
  }
 }
 r.bombs=r.bombs.filter(b=>!b.hit)
 for(const v of r.bits)v.age+=dt
 r.bits=r.bits.filter(v=>v.age<.68)
}

function drawProp(c,o,x,y,w){
 c.save();c.translate(x,y);c.scale(w/100,w/100)
 function face(color,...points){
  c.beginPath()
  for(const pt of points)c.lineTo(...pt)
  c.closePath();c.fillStyle=color;c.fill()
 }
 function oval(a,b,u,v,color){
  c.beginPath();c.ellipse(a,b,u,v,0,0,Math.PI*2);c.fillStyle=color;c.fill()
 }
 if(o.kind==='gate'||o.kind==='tunnel'||o.kind==='rock'){
  if(o.kind==='rock'){c.font='34px sans-serif';c.textAlign='center';c.fillText('🪨',0,0);c.restore();return}
  const gate=o.kind==='gate'
  c.fillStyle=gate?'#fa5129':'#41f4fb';c.fillRect(-20,-32,40,32)
  c.fillStyle='#121537';c.fillRect(-17,-29,34,29)
  if(gate)for(let j=-16;j<16;j+=8)face('#ffad22',[j,0],[j+4,0],[j+8,-10],[j+4,-10])
  c.font='16px sans-serif';c.textAlign='center';c.fillText(gate?'⚡':'🌀',0,-10)
 }else if(o.kind==='box'){
  oval(0,0,13,3,'#11152b66')
  c.translate(0,Math.sin(race.time*4+o.x)*2-3);c.rotate(.1)
  face('#82fbff',[-12,-21],[-5,-27],[13,-27],[8,-21])
  face('#7235df',[8,-21],[13,-27],[13,-7],[8,-1])
  const g=c.createLinearGradient(0,-21,0,0)
  g.addColorStop(0,'#15ccef');g.addColorStop(1,'#8430ef')
  c.fillStyle=g;c.fillRect(-12,-21,20,20)
  c.lineWidth=1;c.strokeStyle='white';c.strokeRect(-12,-21,20,20)
  c.font='19px Turbo';c.textAlign='center';c.fillStyle='white';c.fillText('?',-2,-4)
 }else if(o.kind==='speed'||o.kind==='flight'){
  const blue=o.kind==='flight'
  face(blue?'#80edff':'#bfff6b',[-30,1],[-22,-19],[22,-19],[30,1])
  face(blue?'#0756fa':'#009a47',[-27,0],[-20,-18],[20,-18],[27,0])
  for(const j of [-8,0])face(blue?'#7af8ff':'#83ff56',[-21,j],[0,j-6],[21,j],[19,j-5],[0,j-10],[-19,j-5])
  for(const j of [-8,0])face('white',[-16,j],[0,j-5],[16,j],[16,j-2],[0,j-8],[-16,j-2])
 }else if(o.kind==='ramp'){
  face('#81223a',[-32,1],[-24,-18],[24,-18],[32,1])
  face('#ffb715',[-32,1],[-24,-21],[24,-21],[32,1])
  face('#ff521b',[-28,1],[-21,-21],[21,-21],[28,1])
  for(const j of [-9,-1])face('#fff6b1',[-18,j],[0,j-9],[18,j],[18,j-4],[0,j-12],[-18,j-4])
 }else if(['ice','sand','zap'].includes(o.kind)){
  const [edge,fill,mark]={ice:['#faffff','#65daff','❄️'],sand:['#ffe492','#d88025','🏜️'],zap:['#68ffff','#9b1cc4','⚡']}[o.kind]
  oval(0,0,29,10,edge);oval(0,0,26,8,fill)
  c.textAlign='center';c.font='18px sans-serif';c.fillText(mark,0,2)
 }else if(o.kind){
  const water=o.kind==='water',u=water?47:29
  oval(0,0,u,10,water?'#bafaff':'#14152d')
  oval(0,-1,u-2,8,water?'#14b9ee':'#301956')
  oval(-u*.28,-3,u*.39,1,water?'white':'#905eca')
  oval(u*.34,3,u*.25,1,water?'#a4fffc':'#36689a')
 }else{
  c.font='19px sans-serif';c.textAlign='center'
  c.fillText('💣',0,-18-20*Math.abs(Math.sin(o.age*6)))
 }
 c.restore()
}
function minimap(c,r){
 const radius=Math.min(78,W*.118,H*.114)
 c.save()
 c.translate(W-radius*1.42,65+radius*1.14)
 function point(z,lane=0){
  const a=z*2*Math.PI/lapLength
  const d=radius*(.87+.13*Math.cos(a*(3+track)))+lane*13
  return [d*Math.sin(a)*1.12,-d*Math.cos(a)*.88]
 }
 c.beginPath()
 for(let i=0;i<=160;i++)c.lineTo(...point(i*10))
 c.closePath();c.fillStyle='#10193688';c.fill()
 c.lineJoin='round';c.strokeStyle='#10213c';c.lineWidth=12;c.stroke()
 c.strokeStyle='#cfedff';c.lineWidth=6;c.stroke()
 c.fillStyle='#10213c';c.fillRect(-2,-radius*.88-5,4,10)
 for(const bomb of r.bombs){
  c.beginPath();c.arc(...point(bomb.z,bomb.x),6,0,Math.PI*2)
  c.fillStyle='#151022';c.fill();c.strokeStyle='#ff9221';c.lineWidth=2;c.stroke()
 }
 for(const b of [...r.bots,r]){
  const player=b===r
  c.beginPath();c.arc(...point(b.z,b.x),player?8:5,0,Math.PI*2)
  c.fillStyle=player?'#fff':colors[(b.i+p.car+1)%6]
  c.fill();c.strokeStyle='#091532';c.lineWidth=2;c.stroke()
  if(player){
   c.beginPath();c.arc(...point(b.z),4,0,Math.PI*2);c.fillStyle='#ffb000';c.fill()
  }
 }
 c.restore()
}
