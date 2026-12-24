const wallet = {coins:0, flares:0, stripe:false, magnet:false};
try { Object.assign(wallet, JSON.parse(localStorage.getItem('riverRushBoat'))); } catch {}
function saveWallet() {
  try { localStorage.setItem('riverRushBoat', JSON.stringify(wallet)); } catch {}
}
const shop = document.querySelector('dialog');
const goods = [
  ['flares', 4, 'Shield flare', 'Protects your next launch for 8 seconds.'],
  ['stripe', 6, 'Coral racing stripe', 'Paint a coral stripe down the bow.'],
  ['magnet', 12, 'Coin magnet', 'Permanently doubles your coin pickup range.']
];
function renderShop(){
  document.querySelector('#balance').textContent = wallet.coins+' coins';
  const list=document.querySelector('#goods');
  list.replaceChildren();
  for(const [key,price,name,description] of goods){
    const row=document.createElement('article');
    const label=document.createElement('strong');
    label.textContent=name;
    const detail=document.createElement('small');
    detail.textContent=description;
    const buy=document.createElement('button');
    const owned=key!=='flares' && wallet[key];
    buy.textContent=owned?'Equipped':price+' coins';
    buy.disabled=owned || wallet.coins<price;
    buy.onclick=()=>{
      if(wallet.coins<price || (key!=='flares' && wallet[key])) return;
      wallet.coins-=price;
      if(key==='flares') wallet.flares++; else wallet[key]=true;
      saveWallet(); renderShop();
    };
    if(key==='flares') detail.textContent+=' Packed: '+wallet.flares;
    row.append(label,detail,buy);list.append(row);
  }
}
document.querySelector('#shopButton').onclick=()=>{renderShop();shop.showModal();};
document.querySelector('#closeShop').onclick=()=>shop.close();
