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
const credits=n=>(n/COST).toLocaleString('zh-CN',{maximumFractionDigits:1});
const eth=n=>(n/1e6).toFixed(4);
const pad=n=>String(n).padStart(2,'0');
const storageKey='red-room-v2';
const audio=createGameAudio();
let state,view='arcade',filter='all',busy=false,scenes,toastTimer,flipped=false;
const selectedParts=new Set();let pendingBulkSale=null,stopFireworks=()=>{};
try{state=JSON.parse(localStorage.getItem(storageKey));if(!state||state.version!==1||!Array.isArray(state.inventory)||state.equipped?.length!==8||!state.round||!Number.isSafeInteger(state.balance)||state.balance<0)state=null;}catch{state=null;}
if(!state)state=await initialState();
if(!state.nextGacha){const seed=randomSeed();state.nextGacha={seed,commit:await sha256(seed)};}
function persist(){try{localStorage.setItem(storageKey,JSON.stringify(state));}catch{toast('存储空间不足，无法保存进度.');}}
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
 $('#equip-slots').innerHTML=parts.map((p,i)=>`<button class="equip-slot ${i%2?'right':''} ${p?'equipped':''}" data-choose-slot="${i}" data-slot="${i}" aria-label="${SLOTS[i]} ${p?'号码 '+p.number+' 装备':'空槽位，装备部件'}"><span>${p?pad(p.number):'+'}</span><small>${SLOTS[i]}</small></button>`).join('');
 $('#ticket-numbers').innerHTML=ticket.map(n=>`<span class="ticket-number ${n===null?'empty':''}">${n===null?'—':pad(n)}</span>`).join('');
 const submitted=!!state.round.ticket;$('#submit-ticket').disabled=(!submitted&&!validTicket(ticket))||busy;$('#submit-ticket').innerHTML=`${submitted?'查看已登记组合结果':validTicket(ticket)?'用此组合参与抽奖':'装备部件完成组合'}${icon('arrow')}`;
 renderInventory();renderFairness();if(view==='results')renderResults();$('#character-illustration').innerHTML=characterArt(parts,flipped);persist();
}
function card(part,catalog=false){
 const r=RARITIES[part.rarity],equipped=state.equipped.includes(part.id),collected=state.inventory.some(p=>p.slot===part.slot&&p.rarity===part.rarity);
 return `<article class="part-card ${equipped?'selected':''} ${catalog&&!collected?'uncollected':''}" style="--rarity:${r.color};--aura:${r.color}1c"><div class="part-card-top">${catalog?'':`<label class="part-select"><input type="checkbox" data-select-part="${part.id}" aria-label="${nameFor(part)} 号码 ${pad(part.number)} 选择出售" ${selectedParts.has(part.id)?'checked':''}><span>选择</span></label>`}<span class="rarity">${r.name}</span><span class="part-number">${catalog?`#${pad(part.rarity*8+part.slot+1)}`:pad(part.number)}</span></div><div class="part-art">${partArt(part.slot,part.rarity)}</div><h3 class="part-name">${nameFor(part)}</h3><div class="part-meta"><span>${SLOTS[part.slot]} · ${r.label}</span><span>${catalog?r.chance+'%':part.starter?'STARTER':part.id.slice(-7).toUpperCase()}</span></div>${catalog?`<div class="catalog-status ${collected?'collected':''}">${collected?'✓ 已收集':'未收集'}<span>出售 ${credits(r.sale)} 点数</span></div>`:`<div class="part-card-actions"><button class="equip-button ${equipped?'equipped':''}" data-equip="${part.id}">${equipped?'✓ 已装备':'装备部件'}${equipped?'':icon('plus')}</button><button class="sell-button" data-sell="${part.id}" aria-label="${nameFor(part)} 出售">出售<span>${credits(r.sale)}</span></button></div>`}</article>`;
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
 $('#bulk-count').textContent=`${chosen.length} / ${state.inventory.length} 选择`;$('#bulk-value').textContent=`${credits(total)} 点数`;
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
 modal(`<h2>${all?'出售所有部件':'出售所选部件'}</h2><p>以下 ${parts.length}个部件将出售并获得点数.<br>出售的部件将移出收藏.</p><div class="bulk-sale-tiers">${RARITIES.map((r,i)=>{const count=parts.filter(p=>p.rarity===i).length;return count?`<span style="color:${r.color}">${r.label} ${count}个</span>`:'';}).join('')}</div>${equipped||high?`<p class="bulk-sale-notice">${equipped?`已装备的 ${equipped}个部件也将解除装备.<br>`:''}${high?`传说及以上部件 ${high}个包含在内.`:''}</p>`:''}<div class="bulk-sale-list">${parts.map(p=>`<div><span>${nameFor(p)} · ${pad(p.number)}${state.equipped.includes(p.id)?' · 已装备':''}</span><small>${credits(RARITIES[p.rarity].sale)} 点数</small></div>`).join('')}</div><div class="sale-summary"><span>待出售部件 ${parts.length}个 · 合计</span><strong>${credits(total)} <small>点数</small></strong><span>出售后余额: ${credits(state.balance+total)} 点数</span></div><button class="modal-primary" id="confirm-bulk-sale">${parts.length}个出售并领取点数</button><button class="modal-secondary" data-action="close">取消并保留部件</button>`,'RECYCLE. PLAY AGAIN.');
 pendingBulkSale=parts.map(p=>p.id);
}
function executeBulkSale(){
 if(busy||!pendingBulkSale)return;const ids=pendingBulkSale;pendingBulkSale=null;$('#confirm-bulk-sale').disabled=true;
 const result=sellParts(state,ids);if(!result){audio.play('error');closeModal();toast('持有部件已变化，请重新选择.');return;}
 result.parts.forEach(p=>selectedParts.delete(p.id));audio.play('sell');closeModal();render();toast(`${result.parts.length}个部件已出售 · +${credits(result.value)} 点数`);
}
function navigate(next){
 view=next;$('#arcade-view').hidden=!['arcade','inventory'].includes(next);$('#arcade-view').classList.toggle('full-inventory',next==='inventory');$('#results-view').hidden=next!=='results';$('#fairness-view').hidden=next!=='fairness';
 const names={arcade:'GACHA ARCADE',inventory:'MY NFT PARTS',results:'LOTTERY & REWARDS',fairness:'FAIRNESS CHECK'};$('#breadcrumb').textContent=names[next];document.querySelectorAll('.nav-item').forEach(b=>{b.classList.toggle('active',b.dataset.nav===next);if(b.dataset.nav===next)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});render();window.scrollTo({top:0,behavior:'smooth'});
}
function equip(id,showToast=true){
 const part=state.inventory.find(p=>p.id===id);if(!part)return;
 if(!canEquip(state,part)){audio.play('error');toast('该号码已装备，请选八个不同号码.');return;}
 if(state.equipped[part.slot]===id)return;
 state.equipped[part.slot]=id;audio.play('equip');render();if(showToast)toast(`${SLOTS[part.slot]}至 ${nameFor(part)} · ${pad(part.number)} 装备完成`);
}
function chooseSlot(slot){
 const parts=state.inventory.filter(p=>p.slot===slot);
 modal(`<h2>${SLOTS[slot]} 装备部件</h2><p>使用不同号码的部件组建组合.</p><div class="slot-picker">${parts.length?parts.map(p=>`<button class="slot-pick ${state.equipped[slot]===p.id?'chosen':''}" data-pick="${p.id}"><span class="slot-pick-art">${partArt(p.slot,p.rarity)}</span><span><b style="color:${RARITIES[p.rarity].color}">${nameFor(p)}</b><small>${RARITIES[p.rarity].label} · 抽奖号码 ${pad(p.number)}</small></span><strong>${pad(p.number)}</strong></button>`).join(''):'<div class="empty-state">此槽位没有部件.<br>从扭蛋机抽取新部件.</div>'}</div>${state.equipped[slot]?`<button class="modal-secondary" data-unequip="${slot}">卸下当前部件</button>`:''}`,'ASSEMBLE YOUR SURVIVOR');
}
function showDrop(part){
 const rarity=RARITIES[part.rarity];
 modal(`<div class="modal-rarity" style="color:${rarity.color}">${rarity.name} / ${rarity.label} · ${rarity.chance}%</div><h2>${nameFor(part)}</h2><p>${SLOTS[part.slot]}槽位获得新部件.</p><div class="drop-reveal-stage" style="--drop-color:${rarity.color};--drop-aura:${rarity.color}33"><canvas id="drop-fireworks" aria-hidden="true"></canvas><div class="modal-art">${partArt(part.slot,part.rarity)}</div></div><div class="drop-number"><span>YOUR LOTTERY NUMBER</span><strong class="modal-number">${pad(part.number)}</strong></div><button class="modal-primary" data-drop-equip="${part.id}">装备到幸存者 ${icon('arrow')}</button><button class="modal-secondary" data-drop-sell="${part.id}">立即出售 · ${credits(rarity.sale)} 点数</button><button class="modal-secondary" data-action="close">保留在收藏中</button><p class="modal-inline-note">出售会移除部件并立即发放点数.</p>`,'NEW PART EXTRACTED');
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
  if(needsCredits)toast('获得24免费点数.');
  scenes?.spin();audio.play('spin');
  await new Promise(resolve=>setTimeout(resolve,1400));const part=await finishPending();showDrop(part);audio.play('drop',part.rarity);
 }catch{toast('抽取未完成，刷新可恢复.');}
 finally{busy=false;$('#draw-button').disabled=false;$('#draw-button').classList.remove('extracting');$('#draw-status').textContent='PRESS TO EXTRACT';$('#machine-scene').classList.remove('spin-active');render();}
}
function showSale(id){
 const part=state.inventory.find(p=>p.id===id);if(!part)return;const rarity=RARITIES[part.rarity];
 modal(`<h2>回收部件.</h2><p>${nameFor(part)} · 号码 ${pad(part.number)}<br>出售的部件将移出收藏.${state.equipped.includes(id)?'<br>此部件将同时解除装备.':''}</p><div class="sale-summary"><span>出售所得</span><strong>${credits(rarity.sale)} <small>点数</small></strong><span>出售后余额: ${credits(state.balance+rarity.sale)} 点数</span></div><button class="modal-primary" data-confirm-sell="${id}">出售并领取点数</button><button class="modal-secondary" data-action="close">保留部件</button>`,'RECYCLE. PLAY AGAIN.');
}
function executeSale(id){const result=sellPart(state,id);if(!result){audio.play('error');toast('部件已出售或未持有.');closeModal();return;}audio.play('sell');render();closeModal();toast(`${nameFor(result.part)} 出售完成 · +${credits(result.value)} 点数`);}
function showOdds(){
 modal(`<h2>公开抽取概率.</h2><p>无论稀有度，1–50的每个号码概率相同： 2%.<br>每个槽位概率为12.5%，同一稀有度的八个槽位概率一致.</p><table class="odds-table"><thead><tr><th>稀有度</th><th>稀有度概率</th><th>1种的概率</th><th>出售点数</th></tr></thead><tbody>${[...RARITIES].reverse().map(r=>`<tr><td style="color:${r.color}">${r.label}</td><td>${r.chance}%</td><td>${(r.chance/8).toFixed(r.chance<1?5:3)}%</td><td>${credits(r.sale)}</td></tr>`).join('')}</tbody></table><p class="modal-inline-note">7种稀有度 × 8个槽位 = 56种 · 概率合计 100%<br>神话1/10,000，史诗9/10,000。每次独立抽取，无保底.</p><button class="modal-primary" data-action="open-fairness">查看记录和验证 ${icon('arrow')}</button>`,'TRANSPARENT DROP RATES');
}
function showCatalog(){
 const ownedTypes=new Set(state.inventory.map(p=>`${p.rarity}-${p.slot}`));
 modal(`<h2>地下室的56个部件.</h2><p>7种稀有度 × 8个槽位。已收集 ${ownedTypes.size} / 56种.<br>每个部件抽取时单独分配号码.</p><div class="catalog-tabs">${[...RARITIES].reverse().map((r,i)=>`<button class="${i===0?'active':''}" data-catalog-tier="${RARITIES.indexOf(r)}" style="--tier-color:${r.color}">${r.label}</button>`).join('')}</div><div class="catalog-grid" id="catalog-grid"></div>`,'THE 56 / PARTS ENCYCLOPEDIA');$('#modal').classList.add('wide-modal');renderCatalog(6);
}
function renderCatalog(rarity){$('#catalog-grid').innerHTML=CATALOG.filter(p=>p.rarity===rarity).map(p=>card(p,true)).join('');document.querySelectorAll('[data-catalog-tier]').forEach(b=>b.classList.toggle('active',Number(b.dataset.catalogTier)===rarity));}
$('#modal').addEventListener('close',()=>$('#modal').classList.remove('wide-modal'));
function showGuide(){modal(`<h2>欢迎来到地下游戏厅.</h2><p>移动端轻触红色按钮和部件卡片. PC端可点击按钮或聚焦后按 Enter 或 Space操作.</p>${[['按下红色按钮.','初次获得24免费点数。每次消耗1点，不足时自动补充。每次获得56种部件之一和1–50的号码.'],['组装幸存者.','8个槽位需要装备，不能使用重复号码.'],['8个号码参与抽奖.','提交组合后立即显示结果，号码顺序不限.'],['出售并继续游戏.','出售多余部件可按稀有度获得点数.'],['验证结果.','用公开种子与哈希重算号码，本游戏是本地浏览器演示.']].map((s,i)=>`<div class="guide-step"><span>${pad(i+1)}</span><div><h3>${s[0]}</h3><p>${s[1]}</p></div></div>`).join('')}<button class="modal-primary" data-action="close">进入街机</button>`,'SURVIVOR FIELD GUIDE');}
function showStory(){modal(`<div class="eyebrow">SEOUL / SECTOR 07 / B3</div><h2>世界熄灭之后,<br>只剩一个按钮.</h2><p>城市不再入睡，因为灯火早已熄灭.</p><p>地下三层，一台旧街机发出红光。碎片在里面摇晃，有人得到盔甲，有人找到新的命运.</p><p>八个部件组成一个幸存者，也组成专属抽奖号码.</p><p style="color:#e17e71">地面上空无一物,<br>这里依然可以玩.</p><button class="modal-primary" data-action="close">KEEP THE RED LIGHT ON.</button>`,'RED ROOM / ORIGIN STORY');}
async function submitTicket(){
 if(busy)return;if(state.round.ticket){navigate('results');return;}const ticket=ticketOf(state);if(!validTicket(ticket)){toast('8个槽位需要不同号码的部件.');return;}
 const snapshot=[...ticket];modal(`<h2>你的组合已完成.</h2><p>使用以下号码参加本轮一次.<br>参与免费，已抽到的部件会保留.</p><div class="result-numbers">${snapshot.map(n=>`<span>${pad(n)}</span>`).join('')}</div><p class="modal-inline-note">抽取前种子承诺: <code style="overflow-wrap:anywhere">${state.round.commit}</code></p><button class="modal-primary" id="confirm-ticket">登记并查看结果</button><button class="modal-secondary" data-action="close">编辑组合</button>`,'LOCK IN YOUR DESTINY');
 $('#confirm-ticket').addEventListener('click',async()=>{
  if(busy||state.round.ticket)return;busy=true;$('#confirm-ticket').disabled=true;
  try{const numbers=await lotteryNumbers(state.round.seed);state.round.ticket=snapshot;state.round.result={numbers,matches:matches(snapshot,numbers),claimed:false};state.history.unshift({round:state.round.id,ticket:snapshot,numbers,seed:state.round.seed,commit:state.round.commit});persist();closeModal();navigate('results');audio.play('drop');}catch{audio.play('error');toast('无法准备结果，请重试.');}finally{busy=false;render();}
 },{once:true});
}
function renderResults(){
 const r=state.round;if(!r.result){$('#results-content').innerHTML=`<div class="results-empty">${icon('trophy')}<h3>你的组合还未完成.</h3><p>8个槽位，号码各不相同.<br>使用完成的组合参与本轮演示.</p><button data-nav="arcade">组装幸存者 ${icon('arrow')}</button></div><div class="reward-table">${rewardTable()}</div>`;return;}
 const result=r.result,reward=REWARDS[result.matches];
 $('#results-content').innerHTML=`<div class="result-header"><div class="eyebrow">ROUND #${String(r.id).padStart(4,'0')} / REVEALED</div><h3>${reward?'你在黑暗中找到了机会.':'下一个命运碎片在等你.'}</h3><p>中奖号码 · 匹配不分顺序.</p></div><div class="result-numbers">${result.numbers.map(n=>`<span class="${r.ticket.includes(n)?'match':''}">${pad(n)}</span>`).join('')}</div><p class="your-ticket">我登记的号码: ${r.ticket.map(pad).join(' · ')}</p><div class="result-detail"><div><span>匹配号码</span><strong>${result.matches} / 8</strong></div><div><span>获得点数</span><strong>${credits(reward)} 点数</strong></div></div><div class="result-actions">${reward?`<button class="primary" id="claim-reward" ${result.claimed?'disabled':''}>${result.claimed?'✓ 已加入余额':'领取点数'}</button>`:''}<button id="next-round">开始下一轮演示 ${icon('arrow')}</button></div><div class="result-proof"><h3 class="proof-title">公开的本轮种子</h3><div class="hash-box">${r.seed}</div><button class="verify-button" id="verify-round">验证种子与中奖号码</button></div><div class="reward-table">${rewardTable()}</div>`;
}
function rewardTable(){return `<h3 class="proof-title">奖励与中奖概率</h3><table class="odds-table"><thead><tr><th>匹配数</th><th>精确匹配概率</th><th>奖励 (点数)</th></tr></thead><tbody>${[8,7,6,5,4,3].map(k=>`<tr><td>${k}个</td><td>${(matchProbability(k)*100).toFixed(k>=7?9:6)}%</td><td>${credits(REWARDS[k])}</td></tr>`).join('')}</tbody></table><p class="modal-inline-note">仅发放最高匹配档位的奖励，不支持提现.</p>`;}
function renderFairness(){
 $('#round-commit').textContent=state.round.commit;
 if(!$('#next-commit-full'))$('#round-commit').insertAdjacentHTML('afterend','<p class="next-commit-label">下次抽取种子承诺 · 按钮按下前已固定.</p><div class="hash-box" id="next-commit-full"></div>');$('#next-commit-full').textContent=state.nextGacha.commit;
 $('#proof-list').innerHTML=state.proofs.length?state.proofs.slice(0,20).map(p=>`<div class="proof-row"><div class="proof-row-header"><span>${nameFor(p)} · ${pad(p.number)} · ${RARITIES[p.rarity].label}</span><span>${new Date(p.time).toLocaleString('zh-CN',{timeZone:'Asia/Seoul'})}</span></div><div class="hash-box">COMMIT: ${p.commit}<br>REVEAL: ${p.seed}</div><button class="verify-button" data-verify="${p.id}">用种子重新验证</button></div>`).join(''):'<div class="empty-state">还没有抽取记录，按红色按钮开始.</div>';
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
 if(b.id==='claim-reward'){if(state.round.result&&!state.round.result.claimed){state.round.result.claimed=true;state.balance+=REWARDS[state.round.result.matches];audio.play('reward');render();toast('点数奖励已发放.');}return;}
 if(b.id==='next-round'){if(state.round.result&&REWARDS[state.round.result.matches]&&!state.round.result.claimed){toast('请先领取本轮点数奖励.');return;}b.disabled=true;state.round=await newRound(state.round.id+1);navigate('arcade');toast('新一轮种子哈希已公开.');return;}
 if(b.id==='verify-round'){b.textContent=await verifyLottery({seed:state.round.seed,commit:state.round.commit,numbers:state.round.result.numbers})?'✓ 种子哈希与八个中奖号码均匹配.':'验证失败: 记录不匹配.';return;}
 if(b.dataset.verify){const proof=state.proofs.find(p=>p.id===b.dataset.verify);b.textContent=await verifyGacha(proof)?'✓ 哈希、槽位、号码和稀有度均匹配':'验证失败: 记录不匹配.';return;}
 const actions={odds:showOdds,catalog:showCatalog,help:showGuide,story:showStory,close:closeModal,'open-fairness':()=>{closeModal();navigate('fairness');},rotate:()=>{flipped=!flipped;$('#character-illustration').innerHTML=characterArt(equippedParts(),flipped);}};if(actions[b.dataset.action]){audio.play('ui');actions[b.dataset.action]();}
});
$('#draw-button').addEventListener('click',draw);$('#submit-ticket').addEventListener('click',submitTicket);$('#export-proofs').addEventListener('click',exportProofs);
$('.brand').addEventListener('click',e=>{e.preventDefault();navigate('arcade');});
render();
await document.fonts.ready;
createRedButton();
try{scenes=createScenes(draw);}catch(error){console.error('3D scene unavailable',error);toast('此浏览器 3D 渲染失败，仍可使用游戏按钮.');}
if(state.pending){await finishPending();toast('已恢复抽取并将部件加入收藏.');}
function updateClock(){const seconds=Math.max(0,Math.floor((state.round.expires-Date.now())/1000));const hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60),secs=seconds%60;$('#countdown').innerHTML=`${pad(hours)}<span>:</span>${pad(minutes)}<span>:</span>${pad(secs)}`;}
updateClock();setInterval(updateClock,1000);
