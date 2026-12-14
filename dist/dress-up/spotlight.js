import { MISSIONS, evaluateLook } from './rules.js';

const twists = [
  { briefing: '카페에서는 클래식한 복장에 따뜻한 빛을 더하세요.', looks: ['trench', 'preppy'], detail: '클래식 복장' },
  { briefing: '자신감 있는 미팅 룩에 블랙백을 더하세요.', accessory: 'tote', detail: '클래식 블랙백' },
  { briefing: '한강 산책에는 움직이기 편한 데님이나 봄버를 골라보세요.', looks: ['overalls', 'bomber'], detail: '데님 오버롤 또는 시티 유틸리티' },
  { briefing: '포토월의 마지막 순서입니다. 깊은 색의 드레스로 플래시를 받아보세요.', looks: ['teal', 'gala'], detail: '틸 랩 또는 버건디 갈라' },
  { briefing: '한옥 촬영은 골든 아워에만 진행됩니다.', mood: 'sunset', detail: '골든 아워' },
];

export function studioDay(now = Date.now()) {
  return Math.floor((now + 9 * 60 * 60 * 1000) / 86400000);
}

export function lineup(day) {
  const opening = day % MISSIONS.length;
  return [0, 2, 4].map(offset => {
    const index = (opening + offset) % MISSIONS.length;
    return { ...MISSIONS[index], twist: twists[index] };
  });
}

export function judgeSpotlight(look, brief) {
  const base = evaluateLook(look, brief.id);
  const { twist } = brief;
  const met = (twist.looks?.includes(look.outfit) ?? true)
    && (twist.accessory === undefined || twist.accessory === look.accessory)
    && (twist.mood === undefined || twist.mood === look.mood);
  const score = met ? base.score : Math.min(base.score, 74);
  return {
    ...base, met, score, grade: score >= 90 ? 'S' : score >= 75 ? 'A' : score >= 55 ? 'B' : 'C',
    success: score >= 75, required: twist.detail,
  };
}

export function restoreSpotlight(value, today) {
  if (value?.day !== today) return { day: today, scores: {} };
  const scores = {};
  for (const brief of lineup(today)) {
    const score = value.scores?.[brief.id];
    if (Number.isInteger(score) && score >= 0 && score <= 100) scores[brief.id] = score;
  }
  return { day: today, scores };
}
