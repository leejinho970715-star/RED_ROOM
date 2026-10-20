import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {REACTIONS} from '../dist/dress-up/reactions.js';
import {LOOKS,LOOK_GROUPS,ACCESSORIES,MOODS,MISSIONS,DEFAULT_LOOK,validLook,cloneLook,restoreLook,evaluateLook,rewardForResult} from '../dist/dress-up/rules.js';

test('eighteen distinct outfits are covered exactly once by wardrobe categories',()=>{
  assert.equal(LOOKS.length,18);assert.equal(new Set(LOOKS.map(l=>l.id)).size,18);
  const grouped=LOOK_GROUPS.filter(g=>g.id!=='all').flatMap(g=>g.looks);
  assert.equal(grouped.length,18);assert.equal(new Set(grouped).size,18);
  assert.deepEqual([...grouped].sort(),LOOKS.map(l=>l.id).sort());
});

test('every style challenge is solvable at 100 points and mismatched styles receive lower scores',()=>{
  for(const mission of MISSIONS){
    const perfect={outfit:mission.looks[0],accessory:mission.accessories[0],mood:mission.moods[0]};
    assert.equal(evaluateLook(perfect,mission.id).score,100);
    const wrongOutfit=LOOKS.find(l=>!mission.looks.includes(l.id)).id;
    assert.equal(evaluateLook({...perfect,outfit:wrongOutfit},mission.id).success,false);
  }
  for(const outfit of LOOKS)for(const accessory of ACCESSORIES)for(const mood of MOODS)for(const mission of MISSIONS){
    const result=evaluateLook({outfit:outfit.id,accessory:accessory.id,mood:mood.id},mission.id);
    assert.ok(result.score>=0&&result.score<=100);
  }
});

test('challenge star rewards cannot be farmed by repeats; improving awards only the difference',()=>{
  assert.deepEqual(rewardForResult({},'cafe',50),{earned:1,total:1});
  assert.deepEqual(rewardForResult({cafe:1},'cafe',50),{earned:0,total:1});
  assert.deepEqual(rewardForResult({cafe:1},'cafe',100),{earned:2,total:3});
  assert.deepEqual(rewardForResult({cafe:3},'cafe',100),{earned:0,total:3});
  assert.equal(validLook(DEFAULT_LOOK),true);
  assert.equal(validLook({...DEFAULT_LOOK,outfit:'missing'}),false);
  assert.throws(()=>evaluateLook(DEFAULT_LOOK,'missing'));
});

test('legacy part records restore as full outfits without retaining obsolete layers',()=>{
  const legacy={outfit:'everyday',mode:'parts',parts:{top:'top-knit',bottom:'bottom-denim',outer:'outer-none',shoes:'shoes-flats'},accessory:'mini',mood:'sunset'};
  assert.equal(validLook(legacy),false);
  assert.deepEqual(restoreLook(legacy),{outfit:'everyday',accessory:'mini',mood:'sunset'});
  assert.deepEqual(cloneLook(restoreLook(legacy)),restoreLook(legacy));
  assert.equal(restoreLook({...legacy,mode:'unknown'}),null);
  assert.equal(restoreLook({...legacy,outfit:'missing'}),null);
});

test('dress-up ships the artwork, Y2K UI, OG image, guide and playable stereo BGM',()=>{
  for(const look of LOOKS){const bytes=fs.readFileSync(new URL('../dist/dress-up/assets/'+look.asset,import.meta.url));assert.equal(bytes.subarray(1,4).toString(),'PNG');}
  const html=fs.readFileSync(new URL('../dist/dress-up/index.html',import.meta.url),'utf8');
  assert.match(html,/data-tab="outfits"/);assert.match(html,/data-tab="details"/);assert.doesNotMatch(html,/data-tab="parts"|id="parts-panel"/);
  assert.match(html,/og:image/);assert.match(html,/y2k\.css/);
  const og=fs.readFileSync(new URL('../dist/dress-up/assets/og-virtual-character-dress-up-v1.png',import.meta.url));
  assert.equal(og.subarray(1,4).toString(),'PNG');assert.equal(og.readUInt32BE(16),1733);assert.equal(og.readUInt32BE(20),907);
  assert.ok(fs.existsSync(new URL('../dist/dress-up/guide.html',import.meta.url)));
  const bgm=fs.readFileSync(new URL('../dist/dress-up/assets/seoul-afterglow-v1.wav',import.meta.url));
  assert.equal(bgm.subarray(0,4).toString(),'RIFF');assert.equal(bgm.readUInt16LE(22),2);assert.equal(bgm.readUInt32LE(24),22050);assert.equal(bgm.readUInt32LE(40),22050*48*4);
});

test('runway grades select four different character expressions for actual score outcomes',()=>{
  const samples=[
    [{outfit:'everyday',accessory:'mini',mood:'sunset'},100,'S'],
    [{outfit:'everyday',accessory:'none',mood:'daylight'},75,'A'],
    [{outfit:'office',accessory:'mini',mood:'sunset'},60,'B'],
    [{outfit:'office',accessory:'none',mood:'daylight'},35,'C']
  ];
  assert.equal(new Set(Object.values(REACTIONS).map(r=>r.asset)).size,4);
  for(const [look,score,grade] of samples){
    const result=evaluateLook(look,'cafe');assert.equal(result.score,score);assert.equal(result.grade,grade);
    const bytes=fs.readFileSync(new URL('../dist/dress-up/assets/'+REACTIONS[result.grade].asset,import.meta.url));
    assert.equal(bytes.subarray(1,4).toString(),'PNG');assert.ok(REACTIONS[grade].name&&REACTIONS[grade].message);
  }
});
