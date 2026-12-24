// Fixed square playfield keeps aiming and travel distances identical on phones.
function initArena(r){
 r.hero={x:50,y:80,hp:5,cool:0}
 r.enemies=[15,50,85].map((x,i)=>({x,y:i===1?10:30,hp:3,cool:i+1,i}))
 r.shots=[]
}
function arenaStep(r,dt){
 const h=r.hero
 const dx=Number(down('d')||down('arrowright'))-Number(down('a')||down('arrowleft'))
 const dy=Number(down('s')||down('arrowdown'))-Number(down('w')||down('arrowup'))
 const speed=36/Math.max(1,Math.hypot(dx,dy))
 h.x=clamp(h.x+dx*dt*speed,5,95);h.y=clamp(h.y+dy*dt*speed,5,95)
 const distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y)
 function fire(a,b){
  const v=(a===h?75:26+level*4)/Math.max(.01,distance(a,b))
  r.shots.push({x:a.x,y:a.y,vx:(b.x-a.x)*v,vy:(b.y-a.y)*v,enemy:a!==h,ttl:4})
  a.cool=a===h?.48:3.5-level*.35;tone(a===h?750:260)
 }
 h.cool-=dt
 if(down(' ')&&h.cool<=0)fire(h,r.enemies.reduce((a,b)=>distance(h,a)<distance(h,b)?a:b))
 for(const b of r.enemies){
  b.x=clamp(b.x+dt*13*Math.cos(r.time+b.i*3),6,94)
  b.y+=dt*8*Math.sin(r.time*.8+b.i)
  if((b.cool-=dt)<=0)fire(b,h)
 }
 r.shots=r.shots.filter(s=>{
  s.x+=dt*s.vx;s.y+=dt*s.vy
  const hit=(s.enemy?[h]:r.enemies).find(b=>b.hp&&distance(b,s)<5)
  if(hit){hit.hp--;tone(130);if(hit!==h&&!hit.hp){r.cash+=5;r.eliminated.unshift(hit.i+1)};return false}
  return (s.ttl-=dt)>0&&s.x>0&&s.x<100&&s.y>0&&s.y<100
 })
 r.enemies=r.enemies.filter(b=>b.hp>0)
 if(!h.hp||!r.enemies.length){r.failed=!h.hp;settle(r)}
}
function drawArena(c,r){
 const size=Math.min(W-16,H*.73)
 c.fillStyle='#101934';c.fillRect(0,0,W,H)
 c.save();c.translate((W-size)/2,H*.13);c.scale(size/100,size/100)
 c.fillStyle='#243865';c.fillRect(0,0,100,100)
 c.lineWidth=.2;c.strokeStyle='#55649a'
 for(let i=0;i<100;i+=10)c.strokeRect(i,i,100-2*i,100-2*i)
 c.strokeStyle='#33eeff';c.lineWidth=.8;c.strokeRect(0,0,100,100)
 for(const b of [...r.enemies,r.hero]){
  const self=b===r.hero
  kart(c,b.x,b.y+4,.078,self?p.car:(p.car+b.i+1)%6,self?p.racer:(p.racer+b.i+1)%racers.length,0,0,false,self?p:{})
  c.fillStyle=self?'#6affae':'#ff716d';c.fillRect(b.x-4,b.y-6,8*b.hp/(self?5:3),1.5)
 }
 for(const s of r.shots){c.fillStyle=s.enemy?'#ff8134':'#43ffff';c.beginPath();c.arc(s.x,s.y,1.4,0,7);c.fill()}
 c.restore()
 document.querySelector('#rank').textContent='♥ '+r.hero.hp
 document.querySelector('#lap').textContent=r.enemies.length+' rivals'
 document.querySelector('#money').textContent=r.cash+' coins'
 document.querySelector('.center').textContent=r.time<0?Math.ceil(-r.time):''
}
