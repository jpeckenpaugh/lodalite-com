// Entry 0 is the player. Other IDs match the persistent Grand Prix score columns.
function finishOrder(r){
 if(mode==='arena'){
  const alive=r.enemies.slice().sort((a,b)=>b.hp-a.hp).map(b=>b.i+1)
  r.place=alive.length+1
  return [...alive,0,...r.eliminated]
 }
 if(mode==='trial'||mode==='coins')return r.win?[0]:[]
 const field=r.bots.slice().sort((a,b)=>(a.finishedAt??Infinity)-(b.finishedAt??Infinity)||b.z-a.z)
 const order=field.map(b=>b.i+1)
 if(mode==='survival'&&r.failed)r.place=order.length+1
 order.splice(r.place-1,0,0)
 return order.concat(r.eliminated)
}
function entrant(id){
 if(!id)return {driver:p.racer,car:p.car}
 if(mode==='boss')return {driver:4+boss,car:6+boss}
 return {driver:(p.racer+id)%racers.length,car:(p.car+id)%6}
}
function podium(r){
 if(!r.order.length)return ''
 const steps=[1,0,2].filter(rank=>rank<r.order.length).map(rank=>{
  const id=r.order[rank],{driver}=entrant(id)
  return '<div class="step tier'+rank+'"><div class="podName">'+racers[driver].split(' ')[1]+(id===0?' · YOU':'')+'</div>'+
   '<canvas width="300" height="200" data-entry="'+id+'"></canvas><div class="plinth">'+medals[rank]+' '+ordinal(rank+1)+'</div></div>'
 }).join('')
 return '<div class="podium">'+steps+'</div>'
}
function presentFinish(r){
 for(const c of main.querySelectorAll('[data-entry]')){
  const id=Number(c.dataset.entry),{driver,car}=entrant(id)
  kart(c.getContext('2d'),150,179,1.78,car,driver,0,0,false,id?{}:p,true)
 }
 if(r.win||r.cupWin)cinematic(r.cupWin?'Cup champions!':'Victory!',r.title,true)
}
function cinematic(title,subtitle,victory){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
 const scene=document.createElement('div')
 scene.className='cinematic '+(victory?'celebrate':'travel')
 scene.style.setProperty('--sky',circuits[track].palette[0])
 scene.innerHTML='<div class="banner"><div class="sceneIcon">'+(victory?'🏆':circuits[track].icon)+'</div><h1>'+title+'</h1>'+subtitle+'</div><button>Skip ›</button>'
 if(victory){
  for(let j=0;j<72;j++){
   const bit=document.createElement('i')
   bit.style.cssText='left:'+Math.random()*100+'%;background:'+['#ffda32','#fff','#ff6284','#50efff'][j%4]+';animation-delay:'+Math.random()*.8+'s'
   scene.append(bit)
  }
 }else{
  const kartCanvas=document.createElement('canvas')
  kartCanvas.width=320;kartCanvas.height=200
  kart(kartCanvas.getContext('2d'),160,156,1.52,p.car,p.racer,.3,0,true,p)
  scene.append(kartCanvas)
 }
 main.append(scene)
 scene.querySelector('button').onclick=()=>scene.remove()
 scene.onanimationend=e=>{if(e.target===scene)scene.remove()}
 const notes=victory?[523,659,784,1047]:[440,660]
 notes.forEach((n,i)=>setTimeout(()=>{if(scene.isConnected)tone(n,.32)},i*145))
}
function nextRound(){
 nextCup()
 cinematic(tracks[track],eventTitle(),false)
}
