import {SLOTS,FILTERS,RARITIES,CATALOG,COST,FREE_CREDITS,REWARDS,initialState,newRound,randomSeed,sha256,gachaResult,lotteryNumbers,nameFor,canEquip,ticketOf,validTicket,matches,sellPart,sellParts,matchProbability,verifyGacha,verifyLottery} from './game.js';
import {partArt,characterArt} from './art.js';
import {createScenes} from './scene.js';
import {createRedButton} from './red-button.js';
import {createGameAudio} from './audio.js';
import {celebrateDrop} from './fireworks.js';
import {createNavigation} from './navigation.js';
createNavigation();
const icon = name => `<svg aria-hidden="true" width="18" height="18"><use href="#i-${name}"/></svg>`;
const $=s=>document.querySelector(s);
const credits=n=>(n/COST).toLocaleString('en',{maximumFractionDigits:1});
const eth=n=>(n/1e6).toFixed(4);
const pad=n=>String(n).padStart(2,'0');
const storageKey='red-room-v2';
const audio=createGameAudio();
let state,view='arcade',filter='all',busy=false,scenes,toastTimer,flipped=false;
const selectedParts=new Set();let pendingBulkSale=null,stopFireworks=()=>{};
try{state=JSON.parse(localStorage.getItem(storageKey));if(!state||state.version!==1||!Array.isArray(state.inventory)||state.equipped?.length!==8||!state.round||!Number.isSafeInteger(state.balance)||state.balance<0)state=null;}catch{state=null;}
if(!state)state=await initialState();
if(!state.nextGacha){const seed=randomSeed();state.nextGacha={seed,commit:await sha256(seed)};}
function persist(){try{localStorage.setItem(storageKey,JSON.stringify(state));}catch{toast('Storage is full. Progress could not be saved.');}}
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3500);}
function modal(content,eyebrow='RED ROOM TERMINAL'){stopFireworks();if($('#modal').open)$('#modal').close();$('#modal-content').innerHTML=content;$('#modal-eyebrow').textContent=eyebrow;$('#modal').showModal();}
function closeModal(){stopFireworks();pendingBulkSale=null;$('#modal').close();}
$('#modal').addEventListener('cancel',()=>{stopFireworks();pendingBulkSale=null;});
$('#close-modal').addEventListener('click',closeModal);
$('#modal').addEventListener('click',e=>{if(e.target===$('#modal')){const r=$('#modal').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal();}});
function equippedParts(){return state.equipped.map(id=>state.inventory.find(p=>p.id===id)??null);}
function render(){
 $('#balance').textContent=credits(state.balance);$('#round-id').textContent=String(state.round.id).padStart(4,'0');$('#inventory-count').textContent=pad(state.inventory.length);$('#nav-count').textContent=state.inventory.length;
 $('#next-gacha-commit').textContent=`NEXT SEED / ${state.nextGacha.commit.slice(0,24)}…`;$('#next-gacha-commit').title=state.nextGacha.commit;
 const parts=equippedParts(),ticket=ticketOf(state);$('#equipped-count').textContent=parts.filter(Boolean).length;
 $('#equip-slots').innerHTML=parts.map((p,i)=>`<button class="equip-slot ${i%2?'right':''} ${p?'equipped':''}" data-choose-slot="${i}" data-slot="${i}" aria-label="${SLOTS[i]} ${p?'No. '+p.number+' Equip':'Empty slot, equip part'}"><span>${p?pad(p.number):'+'}</span><small>${SLOTS[i]}</small></button>`).join('');
 $('#ticket-numbers').innerHTML=ticket.map(n=>`<span class="ticket-number ${n===null?'empty':''}">${n===null?'—':pad(n)}</span>`).join('');
 const submitted=!!state.round.ticket;$('#submit-ticket').disabled=(!submitted&&!validTicket(ticket))||busy;$('#submit-ticket').innerHTML=`${submitted?'Check ticket results':validTicket(ticket)?'Enter this lottery ticket':'Equip parts to finish the ticket'}${icon('arrow')}`;
 renderInventory();renderFairness();if(view==='results')renderResults();$('#character-illustration').innerHTML=characterArt(parts,flipped);persist();
}
function card(part,catalog=false){
 const r=RARITIES[part.rarity],equipped=state.equipped.includes(part.id),collected=state.inventory.some(p=>p.slot===part.slot&&p.rarity===part.rarity);
 return `<article class="part-card ${equipped?'selected':''} ${catalog&&!collected?'uncollected':''}" style="--rarity:${r.color};--aura:${r.color}1c"><div class="part-card-top">${catalog?'':`<label class="part-select"><input type="checkbox" data-select-part="${part.id}" aria-label="${nameFor(part)} No. ${pad(part.number)} Select to sell" ${selectedParts.has(part.id)?'checked':''}><span>Select</span></label>`}<span class="rarity">${r.name}</span><span class="part-number">${catalog?`#${pad(part.rarity*8+part.slot+1)}`:pad(part.number)}</span></div><div class="part-art">${partArt(part.slot,part.rarity)}</div><h3 class="part-name">${nameFor(part)}</h3><div class="part-meta"><span>${SLOTS[part.slot]} · ${r.label}</span><span>${catalog?r.chance+'%':part.starter?'STARTER':part.id.slice(-7).toUpperCase()}</span></div>${catalog?`<div class="catalog-status ${collected?'collected':''}">${collected?'✓ Collected':'Uncollected'}<span>Sell ${credits(r.sale)} credits</span></div>`:`<div class="part-card-actions"><button class="equip-button ${equipped?'equipped':''}" data-equip="${part.id}">${equipped?'✓ Equipped':'Equip part'}${equipped?'':icon('plus')}</button><button class="sell-button" data-sell="${part.id}" aria-label="${nameFor(part)} Sell">Sell<span>${credits(r.sale)}</span></button></div>`}</article>`;
}
function renderInventory(){
 for(const id of selectedParts)if(!state.inventory.some(p=>p.id===id))selectedParts.delete(id);
 const owned=[...state.inventory].reverse().filter(p=>filter==='all'||FILTERS[p.slot]===filter);
 const list=view==='inventory'?owned:owned.slice(0,5);
 $('#parts-grid').innerHTML=list.map(p=>card(p)).join('');$('#empty-parts').hidden=list.length>0;
 $('#part-filters').querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.filter===filter));
 renderBulkSelection();
}
function renderBulkSelection(){
 const chosen=state.inventory.filter(p=>selectedParts.has(p.id)),total=chosen.reduce((sum,p)=>sum+RARITIES[p.rarity].sale,0);
 const all=$('#select-all-parts');all.checked=!!state.inventory.length&&chosen.length===state.inventory.length;all.indeterminate=chosen.length>0&&chosen.length<state.inventory.length;all.disabled=busy||!state.inventory.length;
 $('#bulk-count').textContent=`${chosen.length} / ${state.inventory.length} Select`;$('#bulk-value').textContent=`${credits(total)} credits`;
 $('#sell-selected').disabled=busy||!chosen.length;$('#sell-all').disabled=busy||!state.inventory.length;$('#clear-selection').disabled=busy||!chosen.length;
 document.querySelectorAll('[data-select-part]').forEach(input=>{input.checked=selectedParts.has(input.dataset.selectPart);input.disabled=busy;input.closest('.part-card').classList.toggle('bulk-selected',input.checked);});
}
document.addEventListener('change',event=>{
 const input=event.target;
 if(input.id==='select-all-parts'){if(busy)return;if(input.checked)state.inventory.forEach(p=>selectedParts.add(p.id));else selectedParts.clear();audio.play('ui');renderBulkSelection();}
 else if(input.dataset.selectPart){if(busy)return;if(input.checked)selectedParts.add(input.dataset.selectPart);else selectedParts.delete(input.dataset.selectPart);audio.play('ui');renderBulkSelection();}
});
function showBulkSale(all=false){
 if(busy)return;const parts=state.inventory.filter(p=>all||selectedParts.has(p.id));if(!parts.length)return;
 const total=parts.reduce((sum,p)=>sum+RARITIES[p.rarity].sale,0),equipped=parts.filter(p=>state.equipped.includes(p.id)).length,high=parts.filter(p=>p.rarity>=4).length;
 modal(`<h2>${all?'Sell all owned parts':'Sell selected parts'}</h2><p>Selected ${parts.length} parts will be sold for credits.<br>Sold parts leave your collection.</p><div class="bulk-sale-tiers">${RARITIES.map((r,i)=>{const count=parts.filter(p=>p.rarity===i).length;return count?`<span style="color:${r.color}">${r.label} ${count} items</span>`:'';}).join('')}</div>${equipped||high?`<p class="bulk-sale-notice">${equipped?`Equipped: ${equipped} parts will also be unequipped.<br>`:''}${high?`Legendary or higher parts: ${high} included.`:''}</p>`:''}<div class="bulk-sale-list">${parts.map(p=>`<div><span>${nameFor(p)} · ${pad(p.number)}${state.equipped.includes(p.id)?' · Equipped':''}</span><small>${credits(RARITIES[p.rarity].sale)} credits</small></div>`).join('')}</div><div class="sale-summary"><span>Parts to sell ${parts.length} · Total</span><strong>${credits(total)} <small>credits</small></strong><span>Balance after sale: ${credits(state.balance+total)} credits</span></div><button class="modal-primary" id="confirm-bulk-sale">${parts.length} — sell for credits</button><button class="modal-secondary" data-action="close">Cancel and keep parts</button>`,'RECYCLE. PLAY AGAIN.');
 pendingBulkSale=parts.map(p=>p.id);
}
function executeBulkSale(){
 if(busy||!pendingBulkSale)return;const ids=pendingBulkSale;pendingBulkSale=null;$('#confirm-bulk-sale').disabled=true;
 const result=sellParts(state,ids);if(!result){audio.play('error');closeModal();toast('Your parts changed. Select again to sell.');return;}
 result.parts.forEach(p=>selectedParts.delete(p.id));audio.play('sell');closeModal();render();toast(`${result.parts.length} parts sold · +${credits(result.value)} credits`);
}
function navigate(next){
 view=next;$('#arcade-view').hidden=!['arcade','inventory'].includes(next);$('#arcade-view').classList.toggle('full-inventory',next==='inventory');$('#results-view').hidden=next!=='results';$('#fairness-view').hidden=next!=='fairness';
 const names={arcade:'GACHA ARCADE',inventory:'MY NFT PARTS',results:'LOTTERY & REWARDS',fairness:'FAIRNESS CHECK'};$('#breadcrumb').textContent=names[next];document.querySelectorAll('.nav-item').forEach(b=>{b.classList.toggle('active',b.dataset.nav===next);if(b.dataset.nav===next)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});render();window.scrollTo({top:0,behavior:'smooth'});
}
function equip(id,showToast=true){
 const part=state.inventory.find(p=>p.id===id);if(!part)return;
 if(!canEquip(state,part)){audio.play('error');toast('That number is equipped already. Pick eight unique numbers.');return;}
 if(state.equipped[part.slot]===id)return;
 state.equipped[part.slot]=id;audio.play('equip');render();if(showToast)toast(`${SLOTS[part.slot]}on ${nameFor(part)} · ${pad(part.number)} equipped`);
}
function chooseSlot(slot){
 const parts=state.inventory.filter(p=>p.slot===slot);
 modal(`<h2>${SLOTS[slot]} Equip part</h2><p>Build your ticket with unique part numbers.</p><div class="slot-picker">${parts.length?parts.map(p=>`<button class="slot-pick ${state.equipped[slot]===p.id?'chosen':''}" data-pick="${p.id}"><span class="slot-pick-art">${partArt(p.slot,p.rarity)}</span><span><b style="color:${RARITIES[p.rarity].color}">${nameFor(p)}</b><small>${RARITIES[p.rarity].label} · Lottery number ${pad(p.number)}</small></span><strong>${pad(p.number)}</strong></button>`).join(''):'<div class="empty-state">No parts for this slot.<br>Draw new parts from the machine.</div>'}</div>${state.equipped[slot]?`<button class="modal-secondary" data-unequip="${slot}">Unequip current part</button>`:''}`,'ASSEMBLE YOUR SURVIVOR');
}
function showDrop(part){
 const rarity=RARITIES[part.rarity];
 modal(`<div class="modal-rarity" style="color:${rarity.color}">${rarity.name} / ${rarity.label} · ${rarity.chance}%</div><h2>${nameFor(part)}</h2><p>${SLOTS[part.slot]} slot got a new part.</p><div class="drop-reveal-stage" style="--drop-color:${rarity.color};--drop-aura:${rarity.color}33"><canvas id="drop-fireworks" aria-hidden="true"></canvas><div class="modal-art">${partArt(part.slot,part.rarity)}</div></div><div class="drop-number"><span>YOUR LOTTERY NUMBER</span><strong class="modal-number">${pad(part.number)}</strong></div><button class="modal-primary" data-drop-equip="${part.id}">Equip on survivor ${icon('arrow')}</button><button class="modal-secondary" data-drop-sell="${part.id}">Sell now · ${credits(rarity.sale)} credits</button><button class="modal-secondary" data-action="close">Keep in collection</button><p class="modal-inline-note">Selling removes the part and immediately grants credits.</p>`,'NEW PART EXTRACTED');
 stopFireworks=celebrateDrop($('#drop-fireworks'),part.rarity,rarity.color);
}
async function finishPending(){
 const pending=state.pending;if(!pending)return;
 const result=await gachaResult(pending.seed),part={...result,id:`nft-${pending.id}`,typeId:`${result.rarity}-${result.slot}`};
 state.inventory.push(part);state.proofs.unshift({...pending,...result,kind:'gacha',partId:part.id});delete state.pending;const seed=randomSeed();state.nextGacha={seed,commit:await sha256(seed)};render();return part;
}
async function draw(){
 if(busy)return;audio.unlock();audio.play('press');
 busy=true;$('#draw-button').disabled=true;$('#draw-button').classList.add('extracting');renderBulkSelection();$('#draw-status').textContent='EXTRACTING YOUR PART';$('#machine-scene').classList.add('spin-active');
 try{
  const {seed,commit}=state.nextGacha,id=crypto.randomUUID();
  const needsCredits=state.balance<COST;
  state.pending={seed,commit,id,time:Date.now()};state.balance=(needsCredits?state.balance+FREE_CREDITS:state.balance)-COST;persist();$('#balance').textContent=credits(state.balance);
  if(needsCredits)toast('You received 24 free credits.');
  scenes?.spin();audio.play('spin');
  await new Promise(resolve=>setTimeout(resolve,1400));const part=await finishPending();showDrop(part);audio.play('drop',part.rarity);
 }catch{toast('The draw could not finish. Refresh to recover it.');}
 finally{busy=false;$('#draw-button').disabled=false;$('#draw-button').classList.remove('extracting');$('#draw-status').textContent='PRESS TO EXTRACT';$('#machine-scene').classList.remove('spin-active');render();}
}
function showSale(id){
 const part=state.inventory.find(p=>p.id===id);if(!part)return;const rarity=RARITIES[part.rarity];
 modal(`<h2>Recycle this part.</h2><p>${nameFor(part)} · No. ${pad(part.number)}<br>Sold parts leave your collection.${state.equipped.includes(id)?'<br>This equipped part will also be removed from the slot.':''}</p><div class="sale-summary"><span>Sale proceeds</span><strong>${credits(rarity.sale)} <small>credits</small></strong><span>Balance after sale: ${credits(state.balance+rarity.sale)} credits</span></div><button class="modal-primary" data-confirm-sell="${id}">Sell for credits</button><button class="modal-secondary" data-action="close">Keep part</button>`,'RECYCLE. PLAY AGAIN.');
}
function executeSale(id){const result=sellPart(state,id);if(!result){audio.play('error');toast('Part already sold or not owned.');closeModal();return;}audio.play('sell');render();closeModal();toast(`${nameFor(result.part)} Sold · +${credits(result.value)} credits`);}
function showOdds(){
 modal(`<h2>Published draw odds.</h2><p>Each number from 1–50 has the same odds regardless of tier: 2%.<br>Each slot has 12.5% odds. All eight slots are equally likely within a tier.</p><table class="odds-table"><thead><tr><th>Tier</th><th>Tier odds</th><th>1 odds per type</th><th>Sale credits</th></tr></thead><tbody>${[...RARITIES].reverse().map(r=>`<tr><td style="color:${r.color}">${r.label}</td><td>${r.chance}%</td><td>${(r.chance/8).toFixed(r.chance<1?5:3)}%</td><td>${credits(r.sale)}</td></tr>`).join('')}</tbody></table><p class="modal-inline-note">7 tiers × 8 slots = 56 types · total odds 100%<br>Mythic 1/10,000 · Epic 9/10,000. Each draw is independent and has no pity counter.</p><button class="modal-primary" data-action="open-fairness">View history and verification ${icon('arrow')}</button>`,'TRANSPARENT DROP RATES');
}
function showCatalog(){
 const ownedTypes=new Set(state.inventory.map(p=>`${p.rarity}-${p.slot}`));
 modal(`<h2>The 56 basement parts.</h2><p>7 tiers × 8 slots. Collected ${ownedTypes.size} / 56 types.<br>Each part gets a separate lottery number upon drawing.</p><div class="catalog-tabs">${[...RARITIES].reverse().map((r,i)=>`<button class="${i===0?'active':''}" data-catalog-tier="${RARITIES.indexOf(r)}" style="--tier-color:${r.color}">${r.label}</button>`).join('')}</div><div class="catalog-grid" id="catalog-grid"></div>`,'THE 56 / PARTS ENCYCLOPEDIA');$('#modal').classList.add('wide-modal');renderCatalog(6);
}
function renderCatalog(rarity){$('#catalog-grid').innerHTML=CATALOG.filter(p=>p.rarity===rarity).map(p=>card(p,true)).join('');document.querySelectorAll('[data-catalog-tier]').forEach(b=>b.classList.toggle('active',Number(b.dataset.catalogTier)===rarity));}
$('#modal').addEventListener('close',()=>$('#modal').classList.remove('wide-modal'));
function showGuide(){modal(`<h2>Welcome to the underground arcade.</h2><p>On mobile, tap the red button and part cards. PC users can click or focus a button and press Enter or Space to interact.</p>${[['Press the red button.','Start with 24 free credits. A draw costs 1 and replenishes credits if needed. Each draw yields one of 56 parts and a number from 1–50.'],['Build your survivor.','8 slots to equip. Duplicate numbers cannot be equipped together.'],['8 unique numbers enter the lottery.','Register your completed ticket to see the outcome instantly. Number order is irrelevant.'],['Sell and keep playing.','Sell spare parts for credits based on their tier.'],['Verify the outcome.','Recalculate numbers with the published seed and hash. The demo runs locally in your browser.']].map((s,i)=>`<div class="guide-step"><span>${pad(i+1)}</span><div><h3>${s[0]}</h3><p>${s[1]}</p></div></div>`).join('')}<button class="modal-primary" data-action="close">Enter arcade</button>`,'SURVIVOR FIELD GUIDE');}
function showStory(){modal(`<div class="eyebrow">SEOUL / SECTOR 07 / B3</div><h2>After the world went dark,<br>One button remained.</h2><p>The city never slept again. Its lights had already gone out.</p><p>Three floors down, an old arcade machine glows red. Fragments rattle inside. Some find armor, others a new fate.</p><p>Eight parts make a survivor and a lottery number set of your own.</p><p style="color:#e17e71">Nothing remains above ground,<br>You can still play here.</p><button class="modal-primary" data-action="close">KEEP THE RED LIGHT ON.</button>`,'RED ROOM / ORIGIN STORY');}
async function submitTicket(){
 if(busy)return;if(state.round.ticket){navigate('results');return;}const ticket=ticketOf(state);if(!validTicket(ticket)){toast('8 slots require unique numbered parts.');return;}
 const snapshot=[...ticket];modal(`<h2>Your ticket is ready.</h2><p>Enter this round once using these numbers.<br>Entry is free and drawn parts are kept.</p><div class="result-numbers">${snapshot.map(n=>`<span>${pad(n)}</span>`).join('')}</div><p class="modal-inline-note">Pre-draw seed commitment: <code style="overflow-wrap:anywhere">${state.round.commit}</code></p><button class="modal-primary" id="confirm-ticket">Register and view result</button><button class="modal-secondary" data-action="close">Edit ticket</button>`,'LOCK IN YOUR DESTINY');
 $('#confirm-ticket').addEventListener('click',async()=>{
  if(busy||state.round.ticket)return;busy=true;$('#confirm-ticket').disabled=true;
  try{const numbers=await lotteryNumbers(state.round.seed);state.round.ticket=snapshot;state.round.result={numbers,matches:matches(snapshot,numbers),claimed:false};state.history.unshift({round:state.round.id,ticket:snapshot,numbers,seed:state.round.seed,commit:state.round.commit});persist();closeModal();navigate('results');audio.play('drop');}catch{audio.play('error');toast('Could not prepare results. Try again.');}finally{busy=false;render();}
 },{once:true});
}
function renderResults(){
 const r=state.round;if(!r.result){$('#results-content').innerHTML=`<div class="results-empty">${icon('trophy')}<h3>Your ticket awaits.</h3><p>8 unique numbered parts are needed.<br>Enter this demo round with your finished ticket.</p><button data-nav="arcade">Build a survivor ${icon('arrow')}</button></div><div class="reward-table">${rewardTable()}</div>`;return;}
 const result=r.result,reward=REWARDS[result.matches];
 $('#results-content').innerHTML=`<div class="result-header"><div class="eyebrow">ROUND #${String(r.id).padStart(4,'0')} / REVEALED</div><h3>${reward?'You found a chance in the dark.':'The next fragment awaits.'}</h3><p>Winning numbers · Matches count in any order.</p></div><div class="result-numbers">${result.numbers.map(n=>`<span class="${r.ticket.includes(n)?'match':''}">${pad(n)}</span>`).join('')}</div><p class="your-ticket">My numbers: ${r.ticket.map(pad).join(' · ')}</p><div class="result-detail"><div><span>Matches</span><strong>${result.matches} / 8</strong></div><div><span>Credits earned</span><strong>${credits(reward)} credits</strong></div></div><div class="result-actions">${reward?`<button class="primary" id="claim-reward" ${result.claimed?'disabled':''}>${result.claimed?'✓ Added to balance':'Claim credits'}</button>`:''}<button id="next-round">Start next demo round ${icon('arrow')}</button></div><div class="result-proof"><h3 class="proof-title">Revealed round seed</h3><div class="hash-box">${r.seed}</div><button class="verify-button" id="verify-round">Verify seed and winning numbers</button></div><div class="reward-table">${rewardTable()}</div>`;
}
function rewardTable(){return `<h3 class="proof-title">Rewards and winning odds</h3><table class="odds-table"><thead><tr><th>Matches</th><th>Exact match odds</th><th>Reward (credits)</th></tr></thead><tbody>${[8,7,6,5,4,3].map(k=>`<tr><td>${k} items</td><td>${(matchProbability(k)*100).toFixed(k>=7?9:6)}%</td><td>${credits(REWARDS[k])}</td></tr>`).join('')}</tbody></table><p class="modal-inline-note">The highest matching tier awards credits once. There are no withdrawals.</p>`;}
function renderFairness(){
 $('#round-commit').textContent=state.round.commit;
 if(!$('#next-commit-full'))$('#round-commit').insertAdjacentHTML('afterend','<p class="next-commit-label">Next draw seed commitment · Fixed before you press.</p><div class="hash-box" id="next-commit-full"></div>');$('#next-commit-full').textContent=state.nextGacha.commit;
 $('#proof-list').innerHTML=state.proofs.length?state.proofs.slice(0,20).map(p=>`<div class="proof-row"><div class="proof-row-header"><span>${nameFor(p)} · ${pad(p.number)} · ${RARITIES[p.rarity].label}</span><span>${new Date(p.time).toLocaleString('en',{timeZone:'Asia/Seoul'})}</span></div><div class="hash-box">COMMIT: ${p.commit}<br>REVEAL: ${p.seed}</div><button class="verify-button" data-verify="${p.id}">Verify again with the seed</button></div>`).join(''):'<div class="empty-state">No draws recorded. Press the red button to begin.</div>';
}
function exportProofs(){const {seed,...round}=state.round;const payload={notice:'Browser-local demo. Not on-chain or independently guaranteed. Algorithm: SHA-256 rejection sampling.',rarities:RARITIES,proofs:state.proofs,nextGachaCommit:state.nextGacha.commit,history:state.history,round:{...round,...(round.result?{seed}:{})}};const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='red-room-proofs.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),500);}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b||b.disabled)return;
 if(b.dataset.nav){audio.play('ui');navigate(b.dataset.nav);return;}
 if(b.dataset.filter){audio.play('ui');filter=b.dataset.filter;renderInventory();return;}
 if(b.id==='sell-selected'){showBulkSale();return;}
 if(b.id==='sell-all'){showBulkSale(true);return;}
 if(b.id==='clear-selection'){selectedParts.clear();audio.play('ui');renderBulkSelection();return;}
 if(b.id==='confirm-bulk-sale'){executeBulkSale();return;}
 if(b.dataset.equip){equip(b.dataset.equip);return;}
 if(b.dataset.sell){showSale(b.dataset.sell);return;}
 if(b.dataset.chooseSlot!==undefined){chooseSlot(Number(b.dataset.chooseSlot));return;}
 if(b.dataset.pick){equip(b.dataset.pick);closeModal();return;}
 if(b.dataset.unequip!==undefined){state.equipped[Number(b.dataset.unequip)]=null;audio.play('unequip');render();closeModal();return;}
 if(b.dataset.dropEquip){equip(b.dataset.dropEquip);closeModal();return;}
 if(b.dataset.dropSell){executeSale(b.dataset.dropSell);return;}
 if(b.dataset.confirmSell){executeSale(b.dataset.confirmSell);return;}
 if(b.dataset.catalogTier!==undefined){renderCatalog(Number(b.dataset.catalogTier));return;}
 if(b.id==='claim-reward'){if(state.round.result&&!state.round.result.claimed){state.round.result.claimed=true;state.balance+=REWARDS[state.round.result.matches];audio.play('reward');render();toast('Credits awarded.');}return;}
 if(b.id==='next-round'){if(state.round.result&&REWARDS[state.round.result.matches]&&!state.round.result.claimed){toast('Claim this round reward first.');return;}b.disabled=true;state.round=await newRound(state.round.id+1);navigate('arcade');toast('New round seed hash published.');return;}
 if(b.id==='verify-round'){b.textContent=await verifyLottery({seed:state.round.seed,commit:state.round.commit,numbers:state.round.result.numbers})?'✓ Seed hash and all eight winning numbers match.':'Verification failed: Records do not match.';return;}
 if(b.dataset.verify){const proof=state.proofs.find(p=>p.id===b.dataset.verify);b.textContent=await verifyGacha(proof)?'✓ Hash, slot, number and tier match':'Verification failed: Records do not match.';return;}
 const actions={odds:showOdds,catalog:showCatalog,help:showGuide,story:showStory,close:closeModal,'open-fairness':()=>{closeModal();navigate('fairness');},rotate:()=>{flipped=!flipped;$('#character-illustration').innerHTML=characterArt(equippedParts(),flipped);}};if(actions[b.dataset.action]){audio.play('ui');actions[b.dataset.action]();}
});
$('#draw-button').addEventListener('click',draw);$('#submit-ticket').addEventListener('click',submitTicket);$('#export-proofs').addEventListener('click',exportProofs);
$('.brand').addEventListener('click',e=>{e.preventDefault();navigate('arcade');});
render();
await document.fonts.ready;
createRedButton();
try{scenes=createScenes(draw);}catch(error){console.error('3D scene unavailable',error);toast('This browser 3D  rendering failed. Game controls remain available.');}
if(state.pending){await finishPending();toast('Recovered the draw and added its part to your collection.');}
function updateClock(){const seconds=Math.max(0,Math.floor((state.round.expires-Date.now())/1000));const hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60),secs=seconds%60;$('#countdown').innerHTML=`${pad(hours)}<span>:</span>${pad(minutes)}<span>:</span>${pad(secs)}`;}
updateClock();setInterval(updateClock,1000);
