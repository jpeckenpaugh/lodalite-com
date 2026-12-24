// Permanent achievements live in the existing save. A cup is checkpointed between races.
const powers=['Fire dash','Armor','Roar','Mega leap','Quake','Storm']
const modes={
 quick:['🏁 Quick race','Two laps against five rivals.'],
 trial:['⏱ Time trial','Solo run. Beat your personal best without mystery boxes.'],
 coins:['🪙 Coin rush','Collect 25 coins in two laps. Extra coin trails, no rivals.'],
 knockout:['🚩 Elimination','Every 8 seconds the last racer drops out. Stay ahead!'],
 survival:['❤️ Survival','Finish with three lives. Each unblocked hazard or bomb costs one.'],
 arena:['💥 Battle arena','Move freely with arrows or WASD. Space or ⚡ fires at the nearest rival. Dodge shots and defeat all three.']
}
const series=[
 {name:'Coast Cup',route:[0,3,1,4],car:8},
 {name:'World Cup',route:[2,5,4,6],car:9}
]
const bosses=[{name:'Bruno',track:1,move:'Quake sends rocks onto the road'},{name:'Luna',track:5,move:'Storm fires rapid bombs'}]
let mode='quick',region=0,boss=0,retireCupPending=false
function dayKey(){
 const now=new Date()
 return Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/86400000
}
function daily(){
 const day=dayKey()
 if(p.daily?.day!==day)p.daily={day,done:[]}
 const jobs=[
  ['Bank 12 race coins',r=>r.cash>=12],
  ['Release 3 drift boosts',r=>r.drifts>=3],
  ['Use your special twice',r=>r.uses>=2],
  ['Win without manual boost',r=>r.win&&!r.manual&&['quick','cup','boss','knockout'].includes(mode)],
  ['Discover a shortcut',r=>r.shortcuts>0],
  ['Finish a race in under 55s',r=>r.time<55],
  ['Bank 18 race coins',r=>r.cash>=18]
 ]
 return [0,1,2].map((_,i)=>jobs[(day+i*2)%jobs.length])
}
function challenges(){
 const jobs=daily();save()
 return '<h1>Daily challenges</h1><p>Finish a road event to claim rewards. Resets at local midnight.</p>'+
 jobs.map(([name],i)=>'<div class="panel">'+name+'<strong> · '+(p.daily.done.includes(i)?'✓ Claimed':i===2?'Daily decal + 20 coins':'15 coins')+'</strong></div>').join('')+
 '<div class="row">'+go('adventure','Map')+go('setup','Race now','yellow')+'</div>'
}
function accessible(i){return i===6?p.bossWins.length===2:p.total>=gates[i]}
function chest(){
 if(!p.visited.includes(region)||p.chests.includes(region))return
 p.chests.push(region);p.cash+=12;p.total+=12;show('adventure')
}
function retireCupPrompt(){retireCupPending=true;show('adventure')}
function retireCupCancel(){retireCupPending=false;show('adventure')}
function retireCupConfirm(){p.series=null;retireCupPending=false;show('adventure')}
function adventure(){
 if(!p.series)retireCupPending=false
 const order=[0,3,1,4,2,5,6]
 const positions=[[10,70],[23,26],[38,62],[51,24],[64,68],[77,36],[91,68]]
 const path=positions.map(pt=>pt.join(',')).join(' ')
 const nodes=order.map((id,j)=>{
  const [x,y]=positions[j]
  const label=accessible(id)?circuits[id].icon:'🔒'
  return '<button class="node '+(region===id?'selected':'')+'" style="left:'+x+'%;top:'+y+'%" onclick="region='+id+';show(\'adventure\')">'+label+'<small>'+(id===6&&!accessible(id)?'???':tracks[id])+'</small></button>'
 }).join('')
 const unlocked=accessible(region),available=p.visited.includes(region)&&!p.chests.includes(region)
 const hint=region===6?'Defeat both bosses to discover this track':gates[region]+' lifetime coins required'
 const events=bosses.map((b,i)=>btn((p.bossWins.includes(i)?'✓ ':'')+racers[i+4]+' · '+tracks[b.track],"boss="+i+";track="+b.track+";mode='boss';show('setup')",'',!accessible(b.track))).join('')
 const cups=series.map((s,i)=>btn('🏆 '+s.name+' · '+(i?'both bosses':'40 coins'),'beginCup('+i+')','',!s.route.every(accessible)||!!p.series)).join('')
 return '<h1>Adventure</h1><div class="map"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points="'+path+'" fill="none" stroke="#fffaca" stroke-width="5" stroke-dasharray="8 7" vector-effect="non-scaling-stroke"/></svg>'+nodes+'</div>'+
 '<div class="row wrap">'+(unlocked?btn('Race '+tracks[region],"track=region;mode='quick';show('setup')",'yellow')+btn(p.chests.includes(region)?'✓ Opened':available?'🎁 Claim 12 coins':'🎁 Finish to unlock','chest()','',!available):'<strong>'+hint+'</strong>')+'</div>'+
 '<div class="row wrap">'+go('events','Game modes')+go('challenges','Daily challenges')+go('garage','Garage')+'</div>'+
 '<h2>Boss duels</h2><small>Win their racer and kart. Beat both to reveal the hidden circuit.</small><div class="row wrap">'+events+'</div>'+
 '<h2>Grand Prix</h2><small>Four races per cup. Highest total wins a trophy and exclusive kart. Final race breaks ties.</small><div class="row wrap">'+
 (p.series
  ?(retireCupPending
    ?'<div class="retire-confirm" data-retire-confirm="true"><p class="retire-warning">Retire this championship? Standings will be lost.</p><div class="row wrap">'+btn('Confirm retire','retireCupConfirm()','retire-confirm-yes')+btn('Cancel','retireCupCancel()','retire-confirm-cancel yellow')+'</div></div>'
    :btn('Resume '+series[p.series.id].name+' · '+(p.series.round+1)+'/4','nextCup()','yellow')+btn('Retire cup','retireCupPrompt()'))
  :cups)+'</div>'
}
function events(){
 return '<h1>Game modes</h1><div class="events">'+Object.entries(modes).map(([key,[title,info]])=>btn(title+'<small>'+info+'</small>',"mode='"+key+"';show('setup')",'card')).join('')+'</div><div class="row">'+go('adventure','Adventure','yellow')+'</div>'
}
function beginCup(id){
 if(p.series||!series[id].route.every(accessible))return
 p.series={id,round:0,scores:[0,0,0,0,0,0],level}
 nextCup()
}
function nextCup(){
 mode='cup';track=series[p.series.id].route[p.series.round];level=p.series.level;show('setup')
}
function eventTitle(){
 if(mode==='cup')return series[p.series.id].name+' · '+(p.series.round+1)+'/4'
 if(mode==='boss')return 'Duel · '+bosses[boss].name
 return modes[mode][0]
}
function eventInfo(){
 if(mode==='trial'&&p.records[track])return modes.trial[1]+' Best · '+p.records[track].toFixed(2)+'s'
 if(mode==='boss')return bosses[boss].move+'. Win to unlock '+cars[boss+6]+'.'
 if(mode==='cup')return series[p.series.id].route.map((t,i)=>i===p.series.round?'<strong>'+tracks[t]+'</strong>':tracks[t]).join(' › ')
 return modes[mode][1]
}
function initEvent(r){
 Object.assign(r,{eliminated:[],size:1,sizeTime:0,scale:1,lives:3,drifts:0,manual:false,shortcuts:0,uses:0,special:0,armor:0,cut:0,nextOut:8,attack:6,notes:[],title:eventTitle()})
 if(mode==='cup'){p.series.level=level;save()}
 if(mode==='arena'){initArena(r);return}
 if(mode==='boss'){
  r.bots=r.bots.slice(0,1);r.bots[0].boss=true
 }
 if(mode==='coins'||mode==='trial'){
  r.bots=[];r.course=r.course.filter(o=>o.kind!=='box')
  if(mode==='coins')for(let z=35;z<finish;z+=20)r.coins.push({x:.45*Math.sin(z/90),z})
 }
 for(let lap=0;lap<2;lap++){
  const base=lap*lapLength
  r.course.push({kind:'gate',x:lap?-.87:.87,z:base+460},{kind:'tunnel',x:lap?.88:-.88,z:base+1230})
  if(mode==='survival')for(let j=0;j<8;j++)r.course.push({kind:'oil',x:Math.sin(j*4)*.55,z:base+55+j*200})
 }
}
function special(){
 const r=race
 if(page!=='race'||paused||r.time<0||r.special||mode==='arena')return
 r.special=16;r.uses++
 if(p.racer===0){r.boost=Math.max(r.boost,2.3);r.v=Math.max(112,r.v);r.slow=0}
 if(p.racer===1){r.armor=6;r.slow=0;r.ice=0}
 if(p.racer===2||p.racer===4){
  for(const b of r.bots)b.stun=p.racer===2?2.5:1.6
  r.pulse=.7;r.incoming=null
  if(p.racer===4)r.shield=true
 }
 if(p.racer===3){r.air=r.duration=3.2;r.v=Math.max(95,r.v)}
 if(p.racer===5){r.magnet=6;r.boost=1.8}
 flash(powers[p.racer]+'!',990)
}
function shortcut(r,o,dx){
 if(dx>.2)return
 if(o.kind==='gate'&&!r.boost){flash('Boost to break!',340);return}
 r.shortcuts++;r.cut=1.1;r.armor=Math.max(r.armor,1.1)
 r.underwater=o.kind==='tunnel'&&[0,3,6].includes(track)
 r.z=Math.min(finish,r.z+105)
 flash('Shortcut! +105 m',1450)
}
function eventTick(r,dt){
 r.sizeTime=Math.max(0,r.sizeTime-dt)
 if(!r.sizeTime)r.size=1
 r.scale+=(r.size-r.scale)*Math.min(1,dt*12)
 for(const k of ['special','armor','cut'])r[k]=Math.max(0,r[k]-dt)
 if(mode==='boss'&&r.time>=r.attack&&r.bots[0].z<finish&&!r.bots[0].stun){
  r.attack=r.time+(boss?6:8)
  if(boss)r.incoming={lane:r.x,age:0,delay:1.15}
  else{
   r.course.push({kind:'rock',x:r.x,z:r.z+100})
   flash('Quake! Dodge the rock',200)
  }
 }
}
function eventOver(r){
 if(mode==='survival'&&r.lives<=0){r.failed=true;return true}
 if(mode==='knockout'&&r.time>=r.nextOut){
  r.nextOut+=8
  if(r.place===r.bots.length+1){r.failed=true;return true}
  const last=r.bots.reduce((a,b)=>a.z<b.z?a:b)
  r.eliminated.unshift(last.i+1)
  r.bots.splice(r.bots.indexOf(last),1)
  r.bombs=r.bombs.filter(b=>b.target!==last)
  if(!r.bots.length){r.place=1;return true}
  flash('Rival eliminated',850)
 }
 return r.z>=finish
}

function scoreCup(r){
 const cup=p.series,def=series[cup.id]
 const order=r.order
 order.forEach((id,i)=>cup.scores[id]+=[15,12,9,6,3,1][i])
 const ranking=order.slice().sort((a,b)=>cup.scores[b]-cup.scores[a])
 r.notes.push('Standings · '+ranking.map(i=>(i?'Rival '+i:'You')+' '+cup.scores[i]).join(' / '))
 if(++cup.round===4){
  const place=ranking.indexOf(0)+1
  r.notes.push(def.name+' · '+ordinal(place))
  if(place===1){
   r.cupWin=true
   p.champions[cup.id]=true;p.owned[def.car]=true
   r.notes.push('🏆 '+cars[def.car]+' unlocked!');r.bonus+=50
  }
  p.series=null
 }
}
function settle(r){
 if(r.settled)return
 r.settled=true
 const standard=['quick','cup'].includes(mode)
 r.win=standard||mode==='boss'||mode==='knockout'?r.place===1:mode==='coins'?r.cash>=25:!r.failed
 r.order=finishOrder(r)
 r.heading=standard?(medals[r.place-1]||'')+' '+ordinal(r.place)+' place':r.win?'Victory!':'Try again'
 r.score=standard?[0,100,70,50,30,20,10][r.place]:r.win?100:10
 r.bonus=standard?[0,15,10,7,4,3,2][r.place]:r.win?15:0
 const id=track+'-'+level
 if(standard&&r.place<=3)p.cups[id]=Math.min(p.cups[id]||4,r.place)
 if(mode==='trial'){
  const best=p.records[track]
  r.heading=!best||r.time<best?'Personal best!':'Time trial'
  p.records[track]=Math.min(best||Infinity,r.time)
  r.notes.push('Best time · '+p.records[track].toFixed(2)+'s')
 }
 if(mode==='boss'&&r.win&&!p.bossWins.includes(boss)){
  p.bossWins.push(boss);p.owned[boss+6]=true
  r.notes.push('Unlocked '+racers[4+boss]+' and '+cars[6+boss])
  if(p.bossWins.length===2)r.notes.push('Star Harbor and the World Cup are open!')
 }
 if(mode==='cup')scoreCup(r)
 if(mode!=='arena'&&!r.failed){
  if(!p.visited.includes(track)){p.visited.push(track);r.notes.push('Treasure ready on the map!')}
  region=track
  daily().forEach(([name,test],i)=>{
   if(!test(r)||p.daily.done.includes(i))return
   p.daily.done.push(i);r.bonus+=i===2?20:15
   if(i===2&&!p.parts.includes('decal3'))p.parts.push('decal3')
   r.notes.push('Daily ✓ '+name+(i===2?' · Star decal':''))
  })
 }
 const earned=r.cash+r.bonus
 const unlocks=[...tracks,...levels].filter((_,i)=>{const n=[...gates,...limits][i];return p.total<n&&p.total+earned>=n})
 if(unlocks.length)r.notes.push('Unlocked '+unlocks.join(' & '))
 p.cash+=earned;p.total+=earned;p.points+=r.score
 show('results')
}
function results(){
 const r=race
 const again=mode==='cup'?(p.series?btn('Next race','nextRound()','yellow'):''):btn('Race again','start()','yellow')
 return '<h1>'+r.heading+'</h1>'+podium(r)+'<div class="panel">'+r.title+(r.order.length>1?' · '+ordinal(r.place)+' of '+r.order.length:'')+' · '+(mode==='arena'?'':tracks[track]+' · ')+r.time.toFixed(2)+'s<h2>'+star+' +'+r.score+' points '+coin+' +'+(r.cash+r.bonus)+' coins</h2>'+r.cash+' collected + '+r.bonus+' bonus'+r.notes.map(n=>'<p>'+n+'</p>').join('')+'</div><div class="row wrap">'+go('adventure','Adventure')+again+go('events','Modes')+go('garage','Garage')+'</div>'
}
function weather(r){
 const cycle=['Rain','Fog','Storm','Snow','Dust','Storm','Fog']
 return r.z>420&&r.z<1480?cycle[track]:r.z>1900&&r.z<2850?cycle[(track+2)%7]:'Clear'
}
function atmosphere(c,r){
 const sky=weather(r)
 c.save()
 const night=Math.max(0,Math.sin((r.z-900)/2300*Math.PI))*.32
 c.fillStyle='rgba(7,12,69,'+night+')';c.fillRect(0,0,W,H)
 if(sky==='Fog'||sky==='Dust'){
  const g=c.createLinearGradient(0,H*.25,0,H*.82)
  g.addColorStop(0,sky==='Fog'?'#d6efffd9':'#fabe7ac7');g.addColorStop(1,'#ffffff00')
  c.fillStyle=g;c.fillRect(0,0,W,H)
 }else if(sky!=='Clear'){
  const snow=sky==='Snow'
  c.fillStyle='#d6f4ffc9'
  for(let i=0;i<130;i++)c.fillRect((i*127+r.time*51)%W,(i*73+r.time*(snow?80:570))%H,snow?4:1,snow?4:15)
  if(sky==='Storm'&&r.time%5<.2){
   c.strokeStyle='#fff9c6';c.lineWidth=4;c.beginPath()
   for(const [x,y] of [[.4,0],[.35,.15],[.39,.13],[.33,.29]])c.lineTo(x*W,y*H)
   c.stroke()
  }
 }
 if(r.cut){
  if(r.underwater){
   c.fillStyle='#008ad699';c.fillRect(0,0,W,H)
   c.strokeStyle='#99faff';c.lineWidth=2
   for(let i=0;i<30;i++){
    c.beginPath();c.arc(i*137%W,(i*171+r.cut*340)%H,3+i%11,0,Math.PI*2);c.stroke()
   }
  }
  c.strokeStyle='#14214fbf';c.lineWidth=H*.27;c.beginPath();c.ellipse(W/2,H*.68,W*.51,H*.59,0,0,Math.PI*2);c.stroke()
 }
 c.restore()
}
function eventHud(r){
 const task={trial:r.time.toFixed(1)+'s',coins:r.cash+'/25',survival:'♥ '+r.lives,knockout:'Out in '+Math.ceil(r.nextOut-r.time)+'s'}
 document.querySelector('#rank').textContent=task[mode]||ordinal(r.place)+' / '+(r.bots.length+1)
 const q=document.querySelector('#special')
 q.disabled=r.special>0||r.time<0
 q.textContent=powers[p.racer]+' '+(r.special?Math.ceil(r.special)+'s':'[Q]')
 document.querySelector('#weather').textContent=weather(r)+(r.armor?' • Armored':'')+(r.sizeTime?' • '+(r.size>1?'Giant':'Mini')+' '+Math.ceil(r.sizeTime)+'s':'')
}
