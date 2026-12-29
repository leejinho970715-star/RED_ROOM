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
const credits=n=>(n/COST).toLocaleString('ja',{maximumFractionDigits:1});
const eth=n=>(n/1e6).toFixed(4);
const pad=n=>String(n).padStart(2,'0');
const storageKey='red-room-v2';
const audio=createGameAudio();
let state,view='arcade',filter='all',busy=false,scenes,toastTimer,flipped=false;
const selectedParts=new Set();let pendingBulkSale=null,stopFireworks=()=>{};
try{state=JSON.parse(localStorage.getItem(storageKey));if(!state||state.version!==1||!Array.isArray(state.inventory)||state.equipped?.length!==8||!state.round||!Number.isSafeInteger(state.balance)||state.balance<0)state=null;}catch{state=null;}
if(!state)state=await initialState();
if(!state.nextGacha){const seed=randomSeed();state.nextGacha={seed,commit:await sha256(seed)};}
function persist(){try{localStorage.setItem(storageKey,JSON.stringify(state));}catch{toast('空き容量が足りず保存できませんでした.');}}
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
 $('#equip-slots').innerHTML=parts.map((p,i)=>`<button class="equip-slot ${i%2?'right':''} ${p?'equipped':''}" data-choose-slot="${i}" data-slot="${i}" aria-label="${SLOTS[i]} ${p?'番号 '+p.number+' 装着':'空きスロット、装着する'}"><span>${p?pad(p.number):'+'}</span><small>${SLOTS[i]}</small></button>`).join('');
 $('#ticket-numbers').innerHTML=ticket.map(n=>`<span class="ticket-number ${n===null?'empty':''}">${n===null?'—':pad(n)}</span>`).join('');
 const submitted=!!state.round.ticket;$('#submit-ticket').disabled=(!submitted&&!validTicket(ticket))||busy;$('#submit-ticket').innerHTML=`${submitted?'登録結果を確認':validTicket(ticket)?'この組み合わせでくじに参加':'パーツを装着して組み合わせを完成'}${icon('arrow')}`;
 renderInventory();renderFairness();if(view==='results')renderResults();$('#character-illustration').innerHTML=characterArt(parts,flipped);persist();
}
function card(part,catalog=false){
 const r=RARITIES[part.rarity],equipped=state.equipped.includes(part.id),collected=state.inventory.some(p=>p.slot===part.slot&&p.rarity===part.rarity);
 return `<article class="part-card ${equipped?'selected':''} ${catalog&&!collected?'uncollected':''}" style="--rarity:${r.color};--aura:${r.color}1c"><div class="part-card-top">${catalog?'':`<label class="part-select"><input type="checkbox" data-select-part="${part.id}" aria-label="${nameFor(part)} 番号 ${pad(part.number)} 売却対象に選択" ${selectedParts.has(part.id)?'checked':''}><span>選択</span></label>`}<span class="rarity">${r.name}</span><span class="part-number">${catalog?`#${pad(part.rarity*8+part.slot+1)}`:pad(part.number)}</span></div><div class="part-art">${partArt(part.slot,part.rarity)}</div><h3 class="part-name">${nameFor(part)}</h3><div class="part-meta"><span>${SLOTS[part.slot]} · ${r.label}</span><span>${catalog?r.chance+'%':part.starter?'STARTER':part.id.slice(-7).toUpperCase()}</span></div>${catalog?`<div class="catalog-status ${collected?'collected':''}">${collected?'✓ 収集済み':'未収集'}<span>売却 ${credits(r.sale)} クレジット</span></div>`:`<div class="part-card-actions"><button class="equip-button ${equipped?'equipped':''}" data-equip="${part.id}">${equipped?'✓ 装着中':'パーツを装着'}${equipped?'':icon('plus')}</button><button class="sell-button" data-sell="${part.id}" aria-label="${nameFor(part)} 売却">売却<span>${credits(r.sale)}</span></button></div>`}</article>`;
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
 $('#bulk-count').textContent=`${chosen.length} / ${state.inventory.length} 選択`;$('#bulk-value').textContent=`${credits(total)} クレジット`;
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
 modal(`<h2>${all?'全パーツを売却':'選択パーツを売却'}</h2><p>以下の ${parts.length}個のパーツを売却してクレジットを受け取ります.<br>売却したパーツはコレクションから消えます.</p><div class="bulk-sale-tiers">${RARITIES.map((r,i)=>{const count=parts.filter(p=>p.rarity===i).length;return count?`<span style="color:${r.color}">${r.label} ${count}個</span>`:'';}).join('')}</div>${equipped||high?`<p class="bulk-sale-notice">${equipped?`装着中の ${equipped}個のパーツは装着解除されます.<br>`:''}${high?`レジェンダリー以上のパーツ ${high}個を含みます.`:''}</p>`:''}<div class="bulk-sale-list">${parts.map(p=>`<div><span>${nameFor(p)} · ${pad(p.number)}${state.equipped.includes(p.id)?' · 装着中':''}</span><small>${credits(RARITIES[p.rarity].sale)} クレジット</small></div>`).join('')}</div><div class="sale-summary"><span>売却するパーツ ${parts.length}個・合計</span><strong>${credits(total)} <small>クレジット</small></strong><span>売却後の残高: ${credits(state.balance+total)} クレジット</span></div><button class="modal-primary" id="confirm-bulk-sale">${parts.length}個売却して受け取る</button><button class="modal-secondary" data-action="close">キャンセルして保管</button>`,'RECYCLE. PLAY AGAIN.');
 pendingBulkSale=parts.map(p=>p.id);
}
function executeBulkSale(){
 if(busy||!pendingBulkSale)return;const ids=pendingBulkSale;pendingBulkSale=null;$('#confirm-bulk-sale').disabled=true;
 const result=sellParts(state,ids);if(!result){audio.play('error');closeModal();toast('所持パーツが変わりました。選び直してください.');return;}
 result.parts.forEach(p=>selectedParts.delete(p.id));audio.play('sell');closeModal();render();toast(`${result.parts.length}個のパーツを売却 · +${credits(result.value)} クレジット`);
}
function navigate(next){
 view=next;$('#arcade-view').hidden=!['arcade','inventory'].includes(next);$('#arcade-view').classList.toggle('full-inventory',next==='inventory');$('#results-view').hidden=next!=='results';$('#fairness-view').hidden=next!=='fairness';
 const names={arcade:'GACHA ARCADE',inventory:'MY NFT PARTS',results:'LOTTERY & REWARDS',fairness:'FAIRNESS CHECK'};$('#breadcrumb').textContent=names[next];document.querySelectorAll('.nav-item').forEach(b=>{b.classList.toggle('active',b.dataset.nav===next);if(b.dataset.nav===next)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});render();window.scrollTo({top:0,behavior:'smooth'});
}
function equip(id,showToast=true){
 const part=state.inventory.find(p=>p.id===id);if(!part)return;
 if(!canEquip(state,part)){audio.play('error');toast('同じ番号を装着済みです。異なる8つの番号を選んでください.');return;}
 if(state.equipped[part.slot]===id)return;
 state.equipped[part.slot]=id;audio.play('equip');render();if(showToast)toast(`${SLOTS[part.slot]}に ${nameFor(part)} · ${pad(part.number)} 装着完了`);
}
function chooseSlot(slot){
 const parts=state.inventory.filter(p=>p.slot===slot);
 modal(`<h2>${SLOTS[slot]} パーツを装着</h2><p>異なる番号のパーツを選んで運命を組み立てよう.</p><div class="slot-picker">${parts.length?parts.map(p=>`<button class="slot-pick ${state.equipped[slot]===p.id?'chosen':''}" data-pick="${p.id}"><span class="slot-pick-art">${partArt(p.slot,p.rarity)}</span><span><b style="color:${RARITIES[p.rarity].color}">${nameFor(p)}</b><small>${RARITIES[p.rarity].label} · くじ番号 ${pad(p.number)}</small></span><strong>${pad(p.number)}</strong></button>`).join(''):'<div class="empty-state">この部位のパーツがありません.<br>ガチャマシンで新しいパーツを引こう.</div>'}</div>${state.equipped[slot]?`<button class="modal-secondary" data-unequip="${slot}">現在のパーツを外す</button>`:''}`,'ASSEMBLE YOUR SURVIVOR');
}
function showDrop(part){
 const rarity=RARITIES[part.rarity];
 modal(`<div class="modal-rarity" style="color:${rarity.color}">${rarity.name} / ${rarity.label} · ${rarity.chance}%</div><h2>${nameFor(part)}</h2><p>${SLOTS[part.slot]}の新しいパーツを発見.</p><div class="drop-reveal-stage" style="--drop-color:${rarity.color};--drop-aura:${rarity.color}33"><canvas id="drop-fireworks" aria-hidden="true"></canvas><div class="modal-art">${partArt(part.slot,part.rarity)}</div></div><div class="drop-number"><span>YOUR LOTTERY NUMBER</span><strong class="modal-number">${pad(part.number)}</strong></div><button class="modal-primary" data-drop-equip="${part.id}">サバイバーに装着 ${icon('arrow')}</button><button class="modal-secondary" data-drop-sell="${part.id}">すぐに売却 · ${credits(rarity.sale)} クレジット</button><button class="modal-secondary" data-action="close">コレクションに保管</button><p class="modal-inline-note">売却するとパーツが消え、クレジットをすぐに受け取れます.</p>`,'NEW PART EXTRACTED');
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
  if(needsCredits)toast('無料クレジット24を獲得.');
  scenes?.spin();audio.play('spin');
  await new Promise(resolve=>setTimeout(resolve,1400));const part=await finishPending();showDrop(part);audio.play('drop',part.rarity);
 }catch{toast('抽選が完了しませんでした。更新すると復元します.');}
 finally{busy=false;$('#draw-button').disabled=false;$('#draw-button').classList.remove('extracting');$('#draw-status').textContent='PRESS TO EXTRACT';$('#machine-scene').classList.remove('spin-active');render();}
}
function showSale(id){
 const part=state.inventory.find(p=>p.id===id);if(!part)return;const rarity=RARITIES[part.rarity];
 modal(`<h2>パーツをリサイクル.</h2><p>${nameFor(part)} · 番号 ${pad(part.number)}<br>売却したパーツはコレクションから消えます.${state.equipped.includes(id)?'<br>このパーツは装着解除されます.':''}</p><div class="sale-summary"><span>売却で受け取る額</span><strong>${credits(rarity.sale)} <small>クレジット</small></strong><span>売却後の残高: ${credits(state.balance+rarity.sale)} クレジット</span></div><button class="modal-primary" data-confirm-sell="${id}">売却して受け取る</button><button class="modal-secondary" data-action="close">保管する</button>`,'RECYCLE. PLAY AGAIN.');
}
function executeSale(id){const result=sellPart(state,id);if(!result){audio.play('error');toast('すでに売却済みか未所持です.');closeModal();return;}audio.play('sell');render();closeModal();toast(`${nameFor(result.part)} 売却完了 · +${credits(result.value)} クレジット`);}
function showOdds(){
 modal(`<h2>公開抽選確率.</h2><p>等級に関係なく1〜50の各番号は 2%.<br>各部位は12.5%。同じ等級の8部位は同確率.</p><table class="odds-table"><thead><tr><th>等級</th><th>等級確率</th><th>1種の確率</th><th>売却クレジット</th></tr></thead><tbody>${[...RARITIES].reverse().map(r=>`<tr><td style="color:${r.color}">${r.label}</td><td>${r.chance}%</td><td>${(r.chance/8).toFixed(r.chance<1?5:3)}%</td><td>${credits(r.sale)}</td></tr>`).join('')}</tbody></table><p class="modal-inline-note">7等級 × 8部位 = 56種・確率合計 100%<br>神話 1/10,000・エピック 9/10,000。抽選は独立し、天井はありません.</p><button class="modal-primary" data-action="open-fairness">履歴と検証を表示 ${icon('arrow')}</button>`,'TRANSPARENT DROP RATES');
}
function showCatalog(){
 const ownedTypes=new Set(state.inventory.map(p=>`${p.rarity}-${p.slot}`));
 modal(`<h2>地下室の56パーツ.</h2><p>7等級 × 8部位。所持 ${ownedTypes.size} / 56種.<br>くじ番号は抽選時に個別に割り当てられます.</p><div class="catalog-tabs">${[...RARITIES].reverse().map((r,i)=>`<button class="${i===0?'active':''}" data-catalog-tier="${RARITIES.indexOf(r)}" style="--tier-color:${r.color}">${r.label}</button>`).join('')}</div><div class="catalog-grid" id="catalog-grid"></div>`,'THE 56 / PARTS ENCYCLOPEDIA');$('#modal').classList.add('wide-modal');renderCatalog(6);
}
function renderCatalog(rarity){$('#catalog-grid').innerHTML=CATALOG.filter(p=>p.rarity===rarity).map(p=>card(p,true)).join('');document.querySelectorAll('[data-catalog-tier]').forEach(b=>b.classList.toggle('active',Number(b.dataset.catalogTier)===rarity));}
$('#modal').addEventListener('close',()=>$('#modal').classList.remove('wide-modal'));
function showGuide(){modal(`<h2>地下アーケードへようこそ.</h2><p>スマホでは赤ボタンとカードをタップ. PCではクリック、またはボタンをフォーカスして Enter または Spaceを使います.</p>${[['赤いボタンを押そう.','最初に無料24クレジット。1回に1消費し、不足時は次回無料で補充。56種類から1パーツと1〜50の番号が出ます.'],['サバイバーを組み立てよう.','8部位に装着。同じ番号は同時に使えません.'],['8つの番号でくじに参加.','組み合わせを登録すると結果がすぐに表示されます。番号順は自由です.'],['売却してプレイを続けよう.','余ったパーツを等級に応じたクレジットに交換できます.'],['結果を検証しよう.','公開シードとハッシュで番号を再計算できます。ブラウザー内で動くデモです.']].map((s,i)=>`<div class="guide-step"><span>${pad(i+1)}</span><div><h3>${s[0]}</h3><p>${s[1]}</p></div></div>`).join('')}<button class="modal-primary" data-action="close">アーケードへ</button>`,'SURVIVOR FIELD GUIDE');}
function showStory(){modal(`<div class="eyebrow">SEOUL / SECTOR 07 / B3</div><h2>世界の明かりが消えたあと,<br>ひとつのボタンだけが残った.</h2><p>街はもう眠らない。とっくに明かりは消えていたから.</p><p>地下3階で古い筐体が赤く光る。機械の中でパーツが揺れ、ある人は装甲を、ある人は新しい運命を得る.</p><p>8つのパーツでサバイバーと自分だけのくじ番号が完成する.</p><p style="color:#e17e71">地上には何も残っていない,<br>ここではまだ遊べる.</p><button class="modal-primary" data-action="close">KEEP THE RED LIGHT ON.</button>`,'RED ROOM / ORIGIN STORY');}
async function submitTicket(){
 if(busy)return;if(state.round.ticket){navigate('results');return;}const ticket=ticketOf(state);if(!validTicket(ticket)){toast('8部位に異なる番号を装着してください.');return;}
 const snapshot=[...ticket];modal(`<h2>運命の組み合わせが完成.</h2><p>この番号でラウンドに1回参加します.<br>参加は無料で、入手したパーツは保持されます.</p><div class="result-numbers">${snapshot.map(n=>`<span>${pad(n)}</span>`).join('')}</div><p class="modal-inline-note">抽選前シードコミット: <code style="overflow-wrap:anywhere">${state.round.commit}</code></p><button class="modal-primary" id="confirm-ticket">登録して結果を見る</button><button class="modal-secondary" data-action="close">組み合わせを編集</button>`,'LOCK IN YOUR DESTINY');
 $('#confirm-ticket').addEventListener('click',async()=>{
  if(busy||state.round.ticket)return;busy=true;$('#confirm-ticket').disabled=true;
  try{const numbers=await lotteryNumbers(state.round.seed);state.round.ticket=snapshot;state.round.result={numbers,matches:matches(snapshot,numbers),claimed:false};state.history.unshift({round:state.round.id,ticket:snapshot,numbers,seed:state.round.seed,commit:state.round.commit});persist();closeModal();navigate('results');audio.play('drop');}catch{audio.play('error');toast('結果を準備できませんでした。再試行してください.');}finally{busy=false;render();}
 },{once:true});
}
function renderResults(){
 const r=state.round;if(!r.result){$('#results-content').innerHTML=`<div class="results-empty">${icon('trophy')}<h3>まだ組み上がらない運命.</h3><p>8部位に異なる番号を装着しよう.<br>完成した組み合わせでデモラウンドに参加できます.</p><button data-nav="arcade">サバイバーを組み立てる ${icon('arrow')}</button></div><div class="reward-table">${rewardTable()}</div>`;return;}
 const result=r.result,reward=REWARDS[result.matches];
 $('#results-content').innerHTML=`<div class="result-header"><div class="eyebrow">ROUND #${String(r.id).padStart(4,'0')} / REVEALED</div><h3>${reward?'暗闇の中でチャンスを見つけた.':'次の運命の欠片が待っています.'}</h3><p>当選番号・順番は関係ありません.</p></div><div class="result-numbers">${result.numbers.map(n=>`<span class="${r.ticket.includes(n)?'match':''}">${pad(n)}</span>`).join('')}</div><p class="your-ticket">登録した番号: ${r.ticket.map(pad).join(' · ')}</p><div class="result-detail"><div><span>一致した番号</span><strong>${result.matches} / 8</strong></div><div><span>獲得クレジット</span><strong>${credits(reward)} クレジット</strong></div></div><div class="result-actions">${reward?`<button class="primary" id="claim-reward" ${result.claimed?'disabled':''}>${result.claimed?'✓ 残高に追加済み':'クレジットを受け取る'}</button>`:''}<button id="next-round">次のデモラウンド ${icon('arrow')}</button></div><div class="result-proof"><h3 class="proof-title">公開ラウンドシード</h3><div class="hash-box">${r.seed}</div><button class="verify-button" id="verify-round">シードと当選番号を検証</button></div><div class="reward-table">${rewardTable()}</div>`;
}
function rewardTable(){return `<h3 class="proof-title">報酬と当選確率</h3><table class="odds-table"><thead><tr><th>一致数</th><th>一致確率</th><th>報酬 (クレジット)</th></tr></thead><tbody>${[8,7,6,5,4,3].map(k=>`<tr><td>${k}個</td><td>${(matchProbability(k)*100).toFixed(k>=7?9:6)}%</td><td>${credits(REWARDS[k])}</td></tr>`).join('')}</tbody></table><p class="modal-inline-note">一致数に応じた最高報酬を1回付与。出金はできません.</p>`;}
function renderFairness(){
 $('#round-commit').textContent=state.round.commit;
 if(!$('#next-commit-full'))$('#round-commit').insertAdjacentHTML('afterend','<p class="next-commit-label">次回のシードコミット・ボタンを押す前に確定.</p><div class="hash-box" id="next-commit-full"></div>');$('#next-commit-full').textContent=state.nextGacha.commit;
 $('#proof-list').innerHTML=state.proofs.length?state.proofs.slice(0,20).map(p=>`<div class="proof-row"><div class="proof-row-header"><span>${nameFor(p)} · ${pad(p.number)} · ${RARITIES[p.rarity].label}</span><span>${new Date(p.time).toLocaleString('ja',{timeZone:'Asia/Seoul'})}</span></div><div class="hash-box">COMMIT: ${p.commit}<br>REVEAL: ${p.seed}</div><button class="verify-button" data-verify="${p.id}">シードで結果を再検証</button></div>`).join(''):'<div class="empty-state">抽選履歴なし。赤いボタンを押して始めよう.</div>';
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
 if(b.id==='claim-reward'){if(state.round.result&&!state.round.result.claimed){state.round.result.claimed=true;state.balance+=REWARDS[state.round.result.matches];audio.play('reward');render();toast('クレジットを付与しました.');}return;}
 if(b.id==='next-round'){if(state.round.result&&REWARDS[state.round.result.matches]&&!state.round.result.claimed){toast('このラウンドの報酬を先に受け取ってください.');return;}b.disabled=true;state.round=await newRound(state.round.id+1);navigate('arcade');toast('新ラウンドのシードハッシュを公開.');return;}
 if(b.id==='verify-round'){b.textContent=await verifyLottery({seed:state.round.seed,commit:state.round.commit,numbers:state.round.result.numbers})?'✓ シードハッシュと8つの当選番号が一致.':'検証失敗: 記録が一致しません.';return;}
 if(b.dataset.verify){const proof=state.proofs.find(p=>p.id===b.dataset.verify);b.textContent=await verifyGacha(proof)?'✓ ハッシュ・部位・番号・等級が一致':'検証失敗: 記録が一致しません.';return;}
 const actions={odds:showOdds,catalog:showCatalog,help:showGuide,story:showStory,close:closeModal,'open-fairness':()=>{closeModal();navigate('fairness');},rotate:()=>{flipped=!flipped;$('#character-illustration').innerHTML=characterArt(equippedParts(),flipped);}};if(actions[b.dataset.action]){audio.play('ui');actions[b.dataset.action]();}
});
$('#draw-button').addEventListener('click',draw);$('#submit-ticket').addEventListener('click',submitTicket);$('#export-proofs').addEventListener('click',exportProofs);
$('.brand').addEventListener('click',e=>{e.preventDefault();navigate('arcade');});
render();
await document.fonts.ready;
createRedButton();
try{scenes=createScenes(draw);}catch(error){console.error('3D scene unavailable',error);toast('このブラウザーでは 3D 表示に失敗しました。操作は引き続き可能です.');}
if(state.pending){await finishPending();toast('保存された抽選を復元し、コレクションに追加しました.');}
function updateClock(){const seconds=Math.max(0,Math.floor((state.round.expires-Date.now())/1000));const hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60),secs=seconds%60;$('#countdown').innerHTML=`${pad(hours)}<span>:</span>${pad(minutes)}<span>:</span>${pad(secs)}`;}
updateClock();setInterval(updateClock,1000);
