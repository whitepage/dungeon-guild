// Dungeon Guild: every Orca bot and agent as a pixel RPG hero. The worker answers
// 'guild.snapshot' from `orca worktree ps`; this frame polls it and runs one little battle
// per hero, drawn at 120x68 and scaled up with crisp pixels.
import {
  art, blit, px, text, CLASSES, SKINS, HERO_TOP, HERO_STAND, HERO_STEP, HERO_SIT, HERO_CHEER,
  MONSTERS, BAT_UP, KING, CHEST_SHUT, CHEST_OPEN, CHEST_PAL, TENT, TENT_PAL, CROWN, CROWN_PAL
} from './sprites.js'

const W = 120
const H = 68
const FPS = 12
const POLL_MS = 3000
/** How long a hero that just finished celebrates before walking to camp. */
const VICTORY_MS = 30000
const STATS_KEY = 'dungeon-guild.stats'
const HIDE_KEY = 'dungeon-guild.hideResting'
const HERO_X = 26
const FEET = 60
/** The camera: the scene is laid out on 120x68 but only this window of it shows, so sprites read bigger. */
const VIEW = { x: 12, y: 14, w: 96, h: 54 }
/** CSS pixels per dot: fixed, so a wider panel shows a longer scene instead of bigger dots. */
const DOT = 2
/** Logical width of a scene that fills this canvas at DOT css px per dot. */
const fitWidth = (canvas, min) => Math.max(min, Math.round(canvas.clientWidth / DOT) || min)

// ---- helpers --------------------------------------------------------------------------------
const hash = (s) => {
  let h = 2166136261
  for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return h >>> 0
}
const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1))
const base = (p) => String(p).replace(/[/\\]+$/, '').split(/[/\\]/).pop() || p
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
function seeded(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Each hero gets a class when it first shows up: whichever class the heroes on screen have least,
// so a guild of five is one of each. The choice is remembered per hero.
const CLASS_KEY = 'dungeon-guild.classes'
let classMap = {}
try {
  classMap = JSON.parse(localStorage.getItem(CLASS_KEY) || '{}') || {}
} catch {
  classMap = {}
}
function assignClasses(heroes) {
  const used = Object.fromEntries(CLASSES.map((c) => [c.id, 0]))
  const fresh = []
  for (const h of heroes) {
    if (used[classMap[h.id]] !== undefined) used[classMap[h.id]]++
    else fresh.push(h)
  }
  if (!fresh.length) return
  for (const h of fresh) {
    const least = Math.min(...Object.values(used))
    const pick = CLASSES.filter((c) => used[c.id] === least)
    const cls = pick[hash(h.id) % pick.length]
    classMap[h.id] = cls.id
    used[cls.id]++
  }
  try {
    localStorage.setItem(CLASS_KEY, JSON.stringify(classMap))
  } catch {
    // kept for this session only
  }
}
const classOf = (hero) => CLASSES.find((c) => c.id === classMap[hero.id]) ?? CLASSES[hash(hero.name) % CLASSES.length]
const skinOf = (hero) => SKINS[hash(`${hero.name}#skin`) % SKINS.length]

// ---- saved progress: xp, kills, gold per hero -------------------------------------------------
let stats = {}
try {
  stats = JSON.parse(localStorage.getItem(STATS_KEY) || '{}') || {}
} catch {
  stats = {}
}
let statsDirty = false
const statOf = (id) => (stats[id] ??= { xp: 0, kills: 0, gold: 0 })
const levelOf = (xp) => 1 + Math.floor(Math.sqrt(xp / 6))
const xpFor = (lvl) => 6 * (lvl - 1) ** 2
function saveStats() {
  statsDirty = false
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats))
  } catch {
    // kept for this session only
  }
}
setInterval(() => statsDirty && saveStats(), 5000)

// ---- language: Korean or English, from Orca's UI language until the person picks one ---------
const LANG_KEY = 'dungeon-guild.lang'
let lang = (() => {
  try {
    const saved = localStorage.getItem(LANG_KEY)
    if (saved === 'ko' || saved === 'en') return saved
  } catch {}
  const ui = (typeof orca !== 'undefined' && orca.locale) || navigator.language || 'en'
  return String(ui).toLowerCase().startsWith('ko') ? 'ko' : 'en'
})()
/** The name of a class, monster, theme or item in the current language. */
const L = (o) => o[lang] ?? o.ko
const T = {
  ko: {
    planning: '작전 구상',
    hunting: (m, what) => `⚔ ${m} 토벌 중 · ${what}`,
    watching: (n) => `👁 파티원 ${n}명을 지켜보는 중`,
    guarding: '👁 주변을 경계하는 중',
    waiting: '명령을 기다리고 있어요!',
    down: '❗ 위기! 해골왕에게 가로막혔어요',
    questDone: '퀘스트 완료!',
    sleeping: '💤 여관에서 잠들었어요',
    rowToday: '오늘', giant: '거대', elite: '정예', today: (w, k, n, l, c) => `${w} 작업 · ${l}줄 변경 · 커밋 ${c}회 · ${k}마리 처치 · 대기 ${n}회`, dur: (h, m) => (h ? `${h}시간 ${m}분` : `${m}분`),
    rowTitle: '칭호', rowBook: '도감', rowLoot: '희귀품', promoAt: (c, lv) => `Lv.${lv}에 ${c}(으)로 전직`,
    hall: '길드 홀', hallSub: (lv, g) => `길드 Lv.${lv} · 금고 ${g}G`, hallName: (lv) => `모험가 길드 Lv.${lv}`, treasury: '길드 금고',
    hallManage: '🏗 건물 짓기 · 몬스터 도감', buildings: '건물', bestiary: '몬스터 도감', rareFinds: '희귀품 수집',
    innLv: ['', '벽난로', '양탄자와 그림', '샹들리에와 누빔 이불'],
    seasons: { winter: '❄ 겨울', spring: '🌸 봄', summer: '🌿 여름', autumn: '🍂 가을' }, seasonTitle: '계절 효과 켜기/끄기',
    inn: '여관', innName: '모험가의 여관', innGuests: (n) => `${n}명 숙박 중`,
    dozing: '🔥 모닥불 앞에서 졸고 있어요',
    resting: '모닥불에서 휴식 중',
    raidName: (bands, n, cmd, sup) => `⚔ 연합군 · ${bands}개 부대 ${n}명${cmd ? ` + 지휘관 ${cmd}` : ''}${sup ? ` + 지원 ${sup}` : ''}`,
    bossDown: '🏆 보스 격파!',
    raidHunting: (m) => `${m} 대장 토벌 중`,
    handoffSupport: '🤝 핸드오프 지원',
    commanding: '지휘 중',
    master: '길드장',
    alliance: '연합군',
    expedition: '원정대',
    party: '파티',
    members: (n) => `${n}명`,
    lostContact: (e) => `길드와 연락이 끊겼어요: ${e}`,
    noHeroes: '아직 모험을 떠난 영웅이 없어요.',
    stats: (p, h, f, n, k, g) => `파티 <b>${p}</b> · 영웅 <b>${h}</b> · 전투 중 <b>${f}</b> · <span class="need">도움 필요 <b>${n}</b></span> · 처치 <b>${k}</b> · <span class="gold">${g}G</span>`,
    states: { working: '전투 중', monitoring: '경계 중', waiting: '명령 대기', blocked: '위기', done: '퀘스트 완료', idle: '휴식', asleep: '수면' },
    rowClass: '직업', rowParty: '소속', rowWhere: '작업터', rowState: '상태', rowQuest: '퀘스트', rowSkill: '스킬', rowAsk: '요청', rowSaid: '마지막 말', rowAllies: '동맹', rowFamiliars: '소환수', rowRecord: '전적',
    handoff: '핸드오프', message: '메시지',
    record: (k, g) => `몬스터 ${k}마리 처치 · ${g}G`,
    close: '닫기',
    shop: '🛒 상점', owned: '보유', none: '없음',
    openInOrca: 'Orca에서 열기',
    botOpenNote: '봇은 Orca 사이드바에서 열어 주세요',
    moving: '이동하는 중…',
    workerDown: (e) => `워커가 응답하지 않아요: ${e}`,
    folder_workspace: '폴더 워크스페이스는 아직 바로 열 수 없어요. Orca 사이드바에서 열어 주세요',
    agent_gone: '이 에이전트는 더 이상 Orca에 없어요',
    hideResting: '🔥 휴식 숨김', hideRestingTitle: '휴식 중인 영웅 숨기기',
    opening: '길드를 여는 중…',
    langButton: 'EN', langTitle: 'Switch to English',
    demoAsk: '배포해도 될까요? 승인이 필요해요'
  },
  en: {
    planning: 'planning',
    hunting: (m, what) => `⚔ Hunting ${/^[AEIOU]/i.test(m) ? 'an' : 'a'} ${m} · ${what}`,
    watching: (n) => `👁 Watching over ${n} party member${n === 1 ? '' : 's'}`,
    guarding: '👁 On guard',
    waiting: 'Waiting for orders!',
    down: '❗ In trouble! Blocked by the skeleton king',
    questDone: 'Quest complete!',
    sleeping: '💤 Asleep at the inn',
    rowToday: 'Today', giant: 'Giant', elite: 'Elite', today: (w, k, n, l, c) => `${w} at work · ${l} line${l === 1 ? '' : 's'} changed · ${c} commit${c === 1 ? '' : 's'} · ${k} slain · waited ${n}×`, dur: (h, m) => (h ? `${h}h ${m}m` : `${m}m`),
    rowTitle: 'Title', rowBook: 'Bestiary', rowLoot: 'Rare finds', promoAt: (c, lv) => `becomes ${c} at Lv.${lv}`,
    hall: 'Guild hall', hallSub: (lv, g) => `Guild Lv.${lv} · treasury ${g}G`, hallName: (lv) => `Adventurers' Guild Lv.${lv}`, treasury: 'Treasury',
    hallManage: '🏗 Build · Bestiary', buildings: 'Buildings', bestiary: 'Bestiary', rareFinds: 'Rare finds',
    innLv: ['', 'a fireplace', 'a rug and a painting', 'a chandelier and quilts'],
    seasons: { winter: '❄ Winter', spring: '🌸 Spring', summer: '🌿 Summer', autumn: '🍂 Autumn' }, seasonTitle: 'Seasonal effects on/off',
    inn: 'Inn', innName: "Adventurers' Inn", innGuests: (n) => `${n} ${n === 1 ? 'guest' : 'guests'}`,
    dozing: '🔥 Dozing by the campfire',
    resting: 'Resting by the campfire',
    raidName: (bands, n, cmd, sup) => `⚔ Alliance · ${bands} band${bands === 1 ? '' : 's'}, ${n} hero${n === 1 ? '' : 'es'}${cmd ? ` + ${cmd} commander${cmd === 1 ? '' : 's'}` : ''}${sup ? ` + ${sup} support` : ''}`,
    bossDown: '🏆 Boss defeated!',
    raidHunting: (m) => `Hunting the ${m} chief`,
    handoffSupport: '🤝 Handoff support',
    commanding: 'commanding',
    master: 'Guild master',
    alliance: 'Alliance',
    expedition: 'expedition',
    party: 'party',
    members: (n) => `${n} hero${n === 1 ? '' : 'es'}`,
    lostContact: (e) => `Lost contact with the guild: ${e}`,
    noHeroes: 'No heroes have set out yet.',
    stats: (p, h, f, n, k, g) => `Parties <b>${p}</b> · Heroes <b>${h}</b> · Fighting <b>${f}</b> · <span class="need">Need help <b>${n}</b></span> · Kills <b>${k}</b> · <span class="gold">${g}G</span>`,
    states: { working: 'Fighting', monitoring: 'On guard', waiting: 'Awaiting orders', blocked: 'In trouble', done: 'Quest complete', idle: 'Resting', asleep: 'Asleep' },
    rowClass: 'Class', rowParty: 'Party', rowWhere: 'Workspace', rowState: 'State', rowQuest: 'Quest', rowSkill: 'Skill', rowAsk: 'Request', rowSaid: 'Last words', rowAllies: 'Allies', rowFamiliars: 'Familiars', rowRecord: 'Record',
    handoff: 'handoff', message: 'message',
    record: (k, g) => `${k} monster${k === 1 ? '' : 's'} slain · ${g}G`,
    close: 'Close',
    shop: '🛒 Shop', owned: 'Gold', none: 'none',
    openInOrca: 'Open in Orca',
    botOpenNote: 'Open bots from the Orca sidebar',
    moving: 'Switching…',
    workerDown: (e) => `The worker is not answering: ${e}`,
    folder_workspace: "Folder workspaces can't be opened from here yet. Open it from the Orca sidebar",
    agent_gone: 'This agent is no longer in Orca',
    hideResting: '🔥 Hide resting', hideRestingTitle: 'Hide heroes who are resting',
    opening: 'Opening the guild…',
    langButton: '한국어', langTitle: '한국어로 보기',
    demoAsk: 'Can I deploy? I need your approval'
  }
}
/** A string in the current language; functions get `args`. */
const t = (key, ...args) => {
  const v = T[lang][key] ?? T.ko[key]
  return typeof v === 'function' ? v(...args) : v
}

// ---- shop: each hero spends its own gold on upgrades ------------------------------------------
const GEAR = [
  { id: 'weapon', icon: '⚔', ko: '무기 강화', en: 'Weapon', max: 5, base: 15, desc: (l) => (lang === 'en' ? `+${l} damage` : `공격력 +${l}`) },
  { id: 'helmet', icon: '🪖', ko: '투구', en: 'Helmet', max: 4, base: 20, desc: (l) => (lang === 'en' ? `+${l * 6}% crit chance` : `치명타 확률 +${l * 6}%`) },
  { id: 'armor', icon: '🛡', ko: '갑옷', en: 'Armor', max: 4, base: 25, desc: (l) => (lang === 'en' ? `+${l * 20}% XP, blocks ${l * 20}% of hits` : `경험치 +${l * 20}%, 공격 ${l * 20}% 막기`) },
  { id: 'pouch', icon: '💰', ko: '황금 주머니', en: 'Gold pouch', max: 3, base: 30, desc: (l) => (lang === 'en' ? `+${l} gold per kill` : `처치당 골드 +${l}`) }
]
const WEAPON_GLOW = ['#eef4ff', '#6ad0ff', '#7aff8a', '#ffd040', '#ff6aff']
/** Helmet metal [main, shadow] per level: leather, iron, steel, gold. */
const HELM_COLORS = [null, ['#8a6a3a', '#5a4022'], ['#9aa0ac', '#5a606c'], ['#dce4f0', '#8a94a8'], ['#ffd040', '#b8862a']]
/** Armor plate per level: leather, chain, steel, gold. The class colour stays on the centre stripe. */
const ARMOR_COLORS = [null, ['#8a5a32', '#5a3a1e'], ['#8a90a0', '#5a606c'], ['#c8d0de', '#7a8496'], ['#ffd040', '#b8862a']]
/** Compact gear summary for captions, e.g. ⚔+2 👢1; empty when nothing is bought. */
function gearBadge(id) {
  const parts = GEAR.map((item) => [item, gearLv(id, item.id)]).filter(([, l]) => l > 0)
  if (!parts.length) return ''
  const w = gearLv(id, 'weapon')
  return ` <span class="gear"${w ? ` style="color:${WEAPON_GLOW[w - 1]}"` : ''}>${parts.map(([item, l]) => `${item.icon}${item.id === 'weapon' ? '+' : ''}${l}`).join(' ')}</span>`
}
const gearOf = (id) => (statOf(id).gear ??= {})
const gearLv = (id, k) => (id ? gearOf(id)[k] ?? 0 : 0)
const priceOf = (item, lvl) => Math.round(item.base * 1.8 ** lvl * (1 - 0.1 * hallLv('forge')))
/** Attack rhythm in frames. */
const speedOf = (id, cls) => cls.speed
/** Melee: run up to the target once, then stand in front of it and keep striking.
 *  `cur` is where the hero is now; returns its offset this frame, whether it strikes, and the pose. */
function meleeStance(cur, dist, phase, cycle, extra = -1) {
  if (cur < dist) {
    const dx = Math.min(dist, cur + 5)
    return { dx, strike: false, swing: dx >= dist ? 'up' : 'rest', moving: true }
  }
  const on = (p) => phase === p || phase === p + 1
  const swing = on(0) || on(extra) ? 'strike' : phase >= cycle - 3 ? 'up' : 'rest'
  return { dx: dist, strike: phase === 0 || phase === extra, swing, moving: false }
}
/** XP for a kill, with the armor bonus. */
const xpGain = (id, xp) => Math.round(xp * (1 + 0.2 * gearLv(id, 'armor') + 0.1 * hallLv('training')))
/** Armor turns a monster's blow aside now and then. */
const blocks = (id) => Math.random() < 0.2 * gearLv(id, 'armor')
/** Applies a hero's weapon and helmet to one hit. */
function boost(id, dmg, crit) {
  if (!id) return { dmg, crit }
  if (!crit && Math.random() < 0.06 * gearLv(id, 'helmet')) {
    crit = true
    dmg *= 2
  }
  return { dmg: dmg + gearLv(id, 'weapon'), crit }
}
// Boots and the charm left the shop: whoever bought them gets the gold back.
for (const st of Object.values(stats)) {
  const gear = st.gear
  if (!gear) continue
  for (const [key, base] of [['boots', 25], ['charm', 20]]) {
    for (let l = 0; l < (gear[key] ?? 0); l++) st.gold = (st.gold ?? 0) + Math.round(base * 1.8 ** l)
    if (key in gear) {
      delete gear[key]
      statsDirty = true
    }
  }
}
function buy(id, key) {
  const item = GEAR.find((g) => g.id === key)
  const st = statOf(id)
  const lvl = gearLv(id, key)
  if (!item || lvl >= item.max) return false
  const price = priceOf(item, lvl)
  if (st.gold < price) return false
  st.gold -= price
  gearOf(id)[key] = lvl + 1
  saveStats()
  const sim = sims.get(id)
  if (sim) {
    sim.nums.push({ text: 'UP!', x: HERO_X + 3, y: 36, life: 18, color: '#6ad0ff' })
    burst(sim, HERO_X + 8, 50, ['#6ad0ff', '#ffd040', '#ffffff'], 12, { up: 1.5 })
  }
  return true
}


// ---- today's record: how long each hero worked today, what it slew, how often it waited --------
const todayKey = () => {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}
function dayOf(id) {
  const st = statOf(id)
  if (st.day?.d !== todayKey()) st.day = { d: todayKey(), work: 0, kills: 0, waits: 0 }
  return st.day
}
const fmtDur = (ms) => {
  const m = Math.floor(ms / 60000)
  return t('dur', Math.floor(m / 60), m % 60)
}
let lastApplyAt = 0

// ---- class promotion at level 10, and titles earned from the record -------------------------
const PROMO_LV = 10
const PROMOS = {
  knight: { ko: '성기사', en: 'Paladin' },
  mage: { ko: '대마법사', en: 'Archmage' },
  archer: { ko: '레인저', en: 'Ranger' },
  rogue: { ko: '암살자', en: 'Assassin' },
  cleric: { ko: '대주교', en: 'High priest' }
}
const promoted = (hero) => levelOf(statOf(hero.id).xp) >= PROMO_LV
/** The class name to show: the promoted one from level 10. */
const clsName = (hero) => L(promoted(hero) ? PROMOS[classOf(hero).id] : classOf(hero))

// ---- rare drops: now and then a monster leaves something shiny behind -------------------------
const LOOT = [
  { id: 'tusk', from: 'orc', icon: '🦷', ko: '오크 족장의 엄니', en: "Orc chief's tusk" },
  { id: 'coin', from: 'goblin', icon: '🪙', ko: '고블린의 금화', en: 'Goblin gold coin' },
  { id: 'skull', from: 'skeleton', icon: '💀', ko: '고대의 두개골', en: 'Ancient skull' },
  { id: 'core', from: 'slime', icon: '🟢', ko: '슬라임 핵', en: 'Slime core' },
  { id: 'wing', from: 'bat', icon: '🦇', ko: '흡혈박쥐 날개', en: 'Vampire bat wing' },
  { id: 'stone', from: 'golem', icon: '🪨', ko: '골렘의 심장석', en: "Golem's heartstone" },
  { id: 'spore', from: 'mushroom', icon: '🍄', ko: '황금 포자', en: 'Golden spore' },
  { id: 'horn', from: 'beetle', icon: '🪲', ko: '강철 뿔', en: 'Steel horn' },
  { id: 'key', from: 'mimic', icon: '🗝', ko: '미믹이 삼킨 열쇠', en: 'Swallowed key' },
  { id: 'acorn', from: 'treant', icon: '🌰', ko: '고목의 도토리', en: 'Elder acorn' },
  { id: 'fang', from: 'wolf', icon: '🐺', ko: '은빛 송곳니', en: 'Silver fang' },
  { id: 'silk', from: 'spider', icon: '🕸', ko: '달빛 거미줄', en: 'Moonlit silk' },
  { id: 'iris', from: 'eye', icon: '🧿', ko: '꿰뚫는 눈동자', en: 'Piercing iris' },
  { id: 'wisp', from: 'ghost', icon: '👻', ko: '떠도는 혼불', en: 'Wandering wisp' },
  { id: 'scale', from: 'dragon', icon: '🐉', ko: '용의 비늘', en: 'Dragon scale' }
]
/** Books the kill: bestiary, today's count, bosses, and a roll for a rare drop. */
function recordKill(id, type, { boss = false, fx = null, x = 0, y = 0 } = {}) {
  const st = statOf(id)
  st.book ??= {}
  st.book[type] = (st.book[type] ?? 0) + 1
  dayOf(id).kills++
  if (boss) st.bosses = (st.bosses ?? 0) + 1
  const roll = Math.random()
  const drop = roll < 0.005 ? LOOT.find((l) => l.id === 'scale') : roll < (boss ? 0.2 : 0.04) ? LOOT.find((l) => l.from === type) : null
  if (drop) {
    st.loot ??= {}
    st.loot[drop.id] = (st.loot[drop.id] ?? 0) + 1
    if (fx) {
      fx.nums.push({ text: 'RARE!', x, y: y - 8, life: 24, color: '#e08aff' })
      burst(fx, x + 6, y + 6, ['#e08aff', '#ffffff', '#ffd040'], 14, { up: 1.6 })
    }
  }
}
/** Shows the promotion when a kill takes a hero past level 10. */
function promoFx(before, after, fx, x, y) {
  if (before < PROMO_LV && after >= PROMO_LV) {
    fx.nums.push({ text: 'CLASS UP!', x: x - 6, y: y - 10, life: 30, color: '#ffd040' })
    burst(fx, x + 8, y + 8, ['#ffd040', '#ffffff', '#6ad0ff', '#e08aff'], 24, { up: 1.8 })
  }
}
const TITLES = [
  { ko: '전설의 영웅', en: 'Legend', ok: (st) => levelOf(st.xp) >= 20 },
  { ko: '용을 본 자', en: 'Dragon-seer', ok: (st) => (st.loot?.scale ?? 0) > 0 },
  { ko: '수집가', en: 'Collector', ok: (st) => LOOT.filter((l) => st.loot?.[l.id]).length >= 5 },
  { ko: '보스 사냥꾼', en: 'Boss hunter', ok: (st) => (st.bosses ?? 0) >= 30 },
  { ko: '백전노장', en: 'Veteran', ok: (st) => st.kills >= 300 },
  { ko: '연합군 용사', en: 'Alliance champion', ok: (st) => (st.bosses ?? 0) >= 5 },
  {
    ok: (st) => Object.values(st.book ?? {}).some((n) => n >= 30),
    name: (st) => {
      const [type] = Object.entries(st.book).sort((a, b) => b[1] - a[1])[0]
      return lang === 'en' ? `${MONSTERS[type].en} slayer` : `${MONSTERS[type].ko} 사냥꾼`
    }
  },
  { ko: '신참 모험가', en: 'Rookie', ok: (st) => st.kills >= 10 }
]
/** The best title a hero has earned, or '' before its tenth kill. */
function titleOf(id) {
  const st = statOf(id)
  const best = TITLES.find((x) => x.ok(st))
  return best ? (best.name ? best.name(st) : L(best)) : ''
}

// ---- the guild hall: everyone's gold builds the town, and the town helps everyone ------------
const HALL_KEY = 'dungeon-guild.hall'
let hall = {}
try {
  hall = JSON.parse(localStorage.getItem(HALL_KEY) || '{}') || {}
} catch {
  hall = {}
}
function hallLv(k) {
  return hall[k] ?? 0
}
const BUILDINGS = [
  { id: 'forge', icon: '🔨', ko: '대장간', en: 'Forge', cost: [150, 400, 900], desc: (l) => (lang === 'en' ? `shop prices -${l * 10}%` : `상점 가격 -${l * 10}%`) },
  { id: 'training', icon: '🎯', ko: '훈련장', en: 'Training yard', cost: [120, 350, 800], desc: (l) => (lang === 'en' ? `XP +${l * 10}%` : `경험치 +${l * 10}%`) },
  { id: 'vault', icon: '🏦', ko: '금고', en: 'Vault', cost: [100, 300, 700], desc: (l) => (lang === 'en' ? `+${l} gold per kill` : `처치당 골드 +${l}`) },
  { id: 'inn', icon: '🛏', ko: '여관', en: 'Inn', cost: [80, 250, 600], desc: (l) => t('innLv')[l] }
]
const guildLevel = () => 1 + BUILDINGS.reduce((a, b) => a + hallLv(b.id), 0)
const treasury = () => Object.values(stats).reduce((a, st) => a + (st.gold ?? 0), 0)
/** Builds one level of `key`, paid from the richest heroes first. */
function build(key) {
  const b = BUILDINGS.find((x) => x.id === key)
  const lvl = hallLv(key)
  if (!b || lvl >= b.cost.length) return false
  let left = b.cost[lvl]
  if (treasury() < left) return false
  for (const st of Object.values(stats).sort((a, c) => (c.gold ?? 0) - (a.gold ?? 0))) {
    const take = Math.min(st.gold ?? 0, left)
    st.gold -= take
    left -= take
    if (!left) break
  }
  hall[key] = lvl + 1
  try {
    localStorage.setItem(HALL_KEY, JSON.stringify(hall))
  } catch {}
  saveStats()
  hallBuilt = { key, at: tick }
  return true
}
let hallBuilt = null

// ---- seasons: snow in winter, petals in spring, fireflies in summer, leaves in autumn ---------
const SEASON_KEY = 'dungeon-guild.season'
let seasonOn = true
try {
  seasonOn = localStorage.getItem(SEASON_KEY) !== 'false'
} catch {}
function seasonNow() {
  const m = new Date().getMonth() + 1
  return m === 12 || m <= 2 ? 'winter' : m <= 5 ? 'spring' : m <= 8 ? 'summer' : 'autumn'
}
/** Dec 20 to Jan 2: hats and lights. */
function holiday() {
  if (!seasonOn) return false
  const d = new Date()
  return (d.getMonth() === 11 && d.getDate() >= 20) || (d.getMonth() === 0 && d.getDate() <= 2)
}
/** Falling weather over a scene; `x0, y0, w, h` is the area in the scene's own coordinates. */
function seasonFx(g, x0, y0, w, h, salt = 0) {
  if (!seasonOn) return
  const season = seasonNow()
  const n = Math.max(6, Math.round(w / 9))
  for (let i = 0; i < n; i++) {
    const r = seeded(i * 7919 + salt)
    const sx = r() * w
    const speed = 0.4 + r() * 0.5
    const phase = r() * 1000
    if (season === 'winter') {
      const y = (phase + tick * speed * 1.4) % h
      const x = (sx + Math.sin((tick + phase) / 8) * 3 + w) % w
      px(g, r() < 0.3 ? '#dce8ff' : '#ffffff', x0 + Math.round(x), y0 + Math.round(y), 1, 1)
    } else if (season === 'spring') {
      const y = (phase + tick * speed) % h
      const x = (sx + tick * 0.6 + Math.sin((tick + phase) / 5) * 4) % w
      px(g, r() < 0.5 ? '#ffb8d8' : '#ffd8ea', x0 + Math.round(x), y0 + Math.round(y), (tick + i) % 6 < 3 ? 2 : 1, 1)
    } else if (season === 'autumn') {
      if (i % 2) continue
      const y = (phase + tick * speed * 0.9) % h
      const x = (sx - tick * 0.5 + Math.sin((tick + phase) / 4) * 5 + w * 10) % w
      px(g, ['#e8802a', '#c8502a', '#e8b030'][i % 3], x0 + Math.round(x), y0 + Math.round(y), 2, (tick + i) % 8 < 4 ? 1 : 2)
    } else {
      if (i % 3) continue
      const x = (sx + Math.sin((tick + phase) / 9) * 6 + w) % w
      const y = h * 0.35 + Math.sin((tick + phase) / 7) * h * 0.25
      if ((tick + i * 5) % 16 < 9) px(g, '#e8ff8a', x0 + Math.round(x), y0 + Math.round(y), 1, 1)
    }
  }
}

/** Handoff links outlive the prompt that carried them: remembered for a day after last seen. */
const LINKS_KEY = 'dungeon-guild.links'
const LINK_TTL_MS = 24 * 60 * 60 * 1000
let knownLinks = {}
try {
  knownLinks = JSON.parse(localStorage.getItem(LINKS_KEY) || '{}') || {}
} catch {
  knownLinks = {}
}
function rememberLinks(links) {
  const now = Date.now()
  for (const l of links ?? []) {
    const key = [l.from, l.to].sort().join('|')
    const kind = l.kind === 'handoff' || knownLinks[key]?.kind === 'handoff' ? 'handoff' : 'message'
    knownLinks[key] = { from: l.from, to: l.to, kind, seen: now }
  }
  for (const [k, l] of Object.entries(knownLinks)) if (now - l.seen > LINK_TTL_MS) delete knownLinks[k]
  try {
    localStorage.setItem(LINKS_KEY, JSON.stringify(knownLinks))
  } catch {}
  return Object.values(knownLinks)
}
let links = []

let hideResting = false
try {
  hideResting = localStorage.getItem(HIDE_KEY) === 'true'
} catch {}

// ---- backgrounds ----------------------------------------------------------------------------
const THEMES = [
  { id: 'forest', ko: '숲', en: 'forest', sky: ['#8fd0f4', '#a8dcf6', '#c4e8f8'], far: '#7ab87a', near: '#4f8f4a', ground: '#6cbf4a', ground2: '#5aa83e', path: '#c9a46a', path2: '#b08a52' },
  { id: 'dungeon', ko: '던전', en: 'dungeon', wall: '#3b3548', wall2: '#2e2a3a', mortar: '#25212e', ground: '#4a4458', ground2: '#3d3849', path: '#55506a', path2: '#45405a' },
  { id: 'cave', ko: '동굴', en: 'cave', wall: '#2a1f3d', wall2: '#22182f', mortar: '#1a1226', ground: '#3d2f52', ground2: '#33274a', path: '#47395e', path2: '#3a2e50' },
  { id: 'desert', ko: '사막', en: 'desert', sky: ['#f6c46a', '#f8d68a', '#fae6ae'], far: '#e8b868', near: '#d8a050', ground: '#e8c27a', ground2: '#dab26a', path: '#d4a860', path2: '#c49850' },
  { id: 'snow', ko: '설원', en: 'snowfield', sky: ['#9cc0e4', '#b4d2ee', '#cce2f6'], far: '#e6eef8', near: '#c8d8ec', ground: '#eef4fa', ground2: '#dce6f2', path: '#c4d4e8', path2: '#b4c6de' }
]
const themeOf = (party) => THEMES[hash(party.name) % THEMES.length]

const bgCache = new Map()
function background(theme, night, w = W) {
  const key = `${theme.id}|${night}|${w}`
  let c = bgCache.get(key)
  if (c) return c
  c = document.createElement('canvas')
  c.width = w
  c.height = H
  const g = c.getContext('2d')
  const r = seeded(hash(key))
  const indoor = theme.id === 'dungeon' || theme.id === 'cave'
  if (night && !indoor) {
    const bands = ['#141a36', '#1a2244', '#222c52']
    bands.forEach((col, i) => px(g, col, 0, i * 14, w, 14))
  } else if (theme.sky) {
    theme.sky.forEach((col, i) => px(g, col, 0, i * 14, w, 14))
  }
  if (theme.id === 'forest' || theme.id === 'desert' || theme.id === 'snow') {
    // far hills, then near trees or dunes
    for (let x = 0; x < w; x++) {
      const h1 = 8 + Math.round(4 * Math.sin(x / 13 + 1) + 3 * Math.sin(x / 5.3))
      px(g, night ? shade(theme.far, -0.5) : theme.far, x, 42 - h1, 1, h1)
    }
    if (theme.id === 'forest') {
      for (let x = -4; x < w; x += 9 + Math.floor(r() * 5)) {
        const th = 10 + Math.floor(r() * 6)
        const col = night ? '#1e3a2a' : theme.near
        for (let k = 0; k < th; k++) {
          const half = Math.floor((k / th) * 4) + 1
          px(g, col, x + 4 - half, 42 - th + k, half * 2, 1)
        }
      }
    } else if (theme.id === 'desert') {
      if (!night) {
        px(g, '#fff4c0', 92, 6, 10, 10)
        px(g, '#fff4c0', 91, 8, 12, 6)
      }
      for (let x = 0; x < w; x++) {
        const h2 = 4 + Math.round(3 * Math.sin(x / 9 + 2))
        px(g, night ? shade(theme.near, -0.5) : theme.near, x, 42 - h2, 1, h2)
      }
      for (const cx of [14, 104]) {
        const col = night ? '#2a4a2a' : '#4a8a3a'
        px(g, col, cx, 28, 3, 14)
        px(g, col, cx - 3, 31, 2, 5)
        px(g, col, cx - 3, 35, 4, 1)
        px(g, col, cx + 4, 30, 2, 4)
        px(g, col, cx + 2, 33, 3, 1)
      }
    } else {
      for (const [mx, mh] of [[10, 22], [40, 28], [78, 20], [104, 26]]) {
        for (let k = 0; k < mh; k++) {
          const half = Math.floor(k * 0.9)
          px(g, night ? '#5a6a8a' : '#a8b8d0', mx - half, 42 - mh + k, half * 2 + 1, 1)
          if (k < 6) px(g, night ? '#c8d4e8' : '#ffffff', mx - half, 42 - mh + k, half * 2 + 1, 1)
        }
      }
    }
  } else {
    // stone wall of bricks
    const wall = night ? shade(theme.wall, -0.2) : theme.wall
    px(g, wall, 0, 0, w, 44)
    for (let row = 0; row < 11; row++) {
      const off = row % 2 ? 6 : 0
      for (let x = -off; x < w; x += 12) {
        px(g, theme.mortar, x, row * 4, 12, 1)
        px(g, theme.mortar, x, row * 4, 1, 4)
        if (r() < 0.3) px(g, theme.wall2, x + 1, row * 4 + 1, 11, 3)
      }
    }
    if (theme.id === 'cave') {
      for (let x = 2; x < w; x += 7 + Math.floor(r() * 6)) {
        const len = 3 + Math.floor(r() * 7)
        for (let k = 0; k < len; k++) px(g, '#1a1226', x + Math.floor(k / 3), k, Math.max(1, 3 - Math.floor(k / 2)), 1)
      }
      for (const [cx, cy, col] of [[18, 34, '#6af0e0'], [96, 30, '#c07aff'], [60, 38, '#6af0e0']]) {
        px(g, col, cx, cy, 2, 5)
        px(g, col, cx - 2, cy + 2, 2, 3)
        px(g, '#ffffff', cx, cy + 1, 1, 1)
      }
    }
    px(g, shade(wall, -0.35), 0, 42, w, 2)
  }
  // ground, with a path through the middle
  const gr = night ? shade(theme.ground, -0.45) : theme.ground
  const gr2 = night ? shade(theme.ground2, -0.45) : theme.ground2
  px(g, gr, 0, 42, w, H - 42)
  for (let i = 0; i < 70; i++) px(g, gr2, Math.floor(r() * w), 42 + Math.floor(r() * 26), 2, 1)
  const pa = night ? shade(theme.path, -0.45) : theme.path
  const pa2 = night ? shade(theme.path2, -0.45) : theme.path2
  px(g, pa, 0, 54, w, 9)
  for (let i = 0; i < 30; i++) px(g, pa2, Math.floor(r() * w), 54 + Math.floor(r() * 9), 2, 1)
  if (theme.id === 'dungeon' || theme.id === 'cave') {
    for (let x = 0; x < w; x += 10) px(g, shade(gr, -0.25), x, 42, 1, 26)
  }
  bgCache.set(key, c)
  return c
}

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16)
  const f = (v) => Math.max(0, Math.min(255, Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount)))
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, '0')).join('')}`
}

/** What moves in a background: torches, crystals, stars. */
function ambience(g, theme, night, t, w = W) {
  if (theme.id === 'dungeon') {
    for (const x of [12, 104]) {
      px(g, '#5a4030', x, 22, 3, 6)
      const f = t % 3
      px(g, '#ff8a2a', x - 1 + (f === 1 ? 1 : 0), 17, 5, 5)
      px(g, '#ffd040', x, 18 + (f === 2 ? 1 : 0), 3, 3)
      g.globalAlpha = 0.12
      px(g, '#ffb040', x - 7, 12, 17, 17)
      g.globalAlpha = 1
    }
  }
  if (night && theme.sky) {
    const r = seeded(hash(theme.id + 'stars'))
    for (let i = 0; i < 18; i++) {
      const x = Math.floor(r() * w)
      const y = Math.floor(r() * 26)
      if ((i + Math.floor(t / 6)) % 5 !== 0) px(g, '#e8eeff', x, y)
    }
    px(g, '#f4f0d0', 92, 16, 6, 6)
    px(g, '#141a36', 95, 15, 5, 5)
  } else if (theme.id === 'forest' || theme.id === 'snow') {
    const cx = ((t / 3) % (w + 30)) - 20
    px(g, '#ffffff', cx, 8, 14, 3)
    px(g, '#ffffff', cx + 3, 6, 7, 2)
    if (theme.id === 'snow') {
      for (let i = 0; i < 14; i++) px(g, '#ffffff', (i * 37 + t) % w, (i * 23 + t * 1.5) % 44)
    }
  }
}

// ---- drawing heroes and monsters --------------------------------------------------------------
/** Promoted heroes (level 10+) carry a sign of the new class behind them: a paladin's glow, an
 *  archmage's rune circle, an assassin's shadow, a high priest's wings of light. */
function drawPromoBack(g, hero, cls, rows, pal, x, y, flip, pose) {
  const X = (dx) => (flip ? x + 15 - dx : x + dx)
  const P = (col, dx, dy, w = 1, h = 1) => px(g, col, flip ? X(dx) - w + 1 : X(dx), y + dy, w, h)
  g.globalAlpha = 0.22 + (tick % 12 < 6 ? 0.06 : 0)
  px(g, cls.pal.A, x + 2, y - 1, 12, 18)
  g.globalAlpha = 1
  if (cls.id === 'rogue') {
    blit(g, art(`hero-${pose}`, rows, pal, '#4a2a6a'), (flip ? 3 : -3) + x, y, { flip, alpha: 0.45 })
  } else if (cls.id === 'cleric') {
    g.globalAlpha = 0.8
    const flap = tick % 10 < 5 ? 0 : 1
    P('#ffffff', 1, 5 - flap, 2, 6)
    P('#ffffff', 0, 4 - flap, 1, 5)
    P('#fff2c0', -1, 3 - flap, 1, 4)
    P('#ffffff', 3, 7, 1, 4)
    g.globalAlpha = 1
  } else if (cls.id === 'mage') {
    for (let i = 0; i < 6; i++) {
      const a = tick / 4 + (i * Math.PI) / 3
      px(g, i % 2 ? '#c08aff' : '#6ad0ff', x + 8 + Math.round(Math.cos(a) * 8), y + 16 + Math.round(Math.sin(a) * 1.5), 1, 1)
    }
  }
}

/** A hero's colours: class, skin, and whatever helmet and armor it wears. */
function heroPal(hero) {
  const cls = classOf(hero)
  const pal = { ...cls.pal, S: skinOf(hero) }
  const helm = HELM_COLORS[gearLv(hero.id, 'helmet')]
  if (helm) [pal.H, pal.h] = helm
  const armor = ARMOR_COLORS[gearLv(hero.id, 'armor')]
  if (armor) [pal.A, pal.a] = [armor[0], cls.pal.A]
  return pal
}
function drawHero(g, hero, x, y, pose, { flash = null, weapon = 'rest', flip = false } = {}) {
  const cls = classOf(hero)
  const pal = heroPal(hero)
  const rows = { stand: HERO_STAND, step: HERO_STEP, sit: HERO_SIT, cheer: HERO_CHEER }[pose] ?? HERO_STAND
  const top = pose === 'sit' ? y + 2 : y
  if (!flash && promoted(hero)) drawPromoBack(g, hero, cls, rows, pal, x, top, flip, pose)
  if (pose !== 'sit' && pose !== 'cheer') drawWeapon(g, cls.id, x, top, weapon, flip, 'back', gearLv(hero.id, 'weapon'))
  blit(g, art(`hero-${pose}`, rows, pal, flash), x, top, { flip })
  if (cls.id === 'mage' && hero.kind !== 'bot' && !gearLv(hero.id, 'helmet')) {
    const hx = flip ? x + 6 : x + 7
    px(g, flash ?? pal.H, hx, top - 1, 2, 1)
    px(g, flash ?? pal.H, flip ? hx : hx + 1, top - 2, 1, 1)
  }
  if (hero.kind === 'bot') blit(g, art('crown', CROWN, CROWN_PAL), x + 5, top - 2)
  if (pose !== 'sit' && pose !== 'cheer') drawWeapon(g, cls.id, x, top, weapon, flip, 'front', gearLv(hero.id, 'weapon'))
  if (!flash) drawGear(g, hero, x, top, flip)
}

/** Bought gear shows on the hero: a helmet that grows a plume and wings, armor that turns to
 *  plate with shoulder guards, weapon sparkles, a gold pouch and, once a hero is well equipped,
 *  a golden glow under its feet. */
function drawGear(g, hero, x, y, flip) {
  const X = (dx) => (flip ? x + 15 - dx : x + dx)
  const P = (col, dx, dy, w = 1, h = 1) => px(g, col, flip ? X(dx) - w + 1 : X(dx), y + dy, w, h)
  const seed = hash(hero.id)
  const w = gearLv(hero.id, 'weapon')
  const helm = gearLv(hero.id, 'helmet')
  const armor = gearLv(hero.id, 'armor')
  const pouch = gearLv(hero.id, 'pouch')
  const total = w + helm + armor + pouch
  // golden ground glow for a well-equipped hero (8+ upgrades), brighter when maxed
  if (total >= 8) {
    g.globalAlpha = total >= 15 ? 0.55 : 0.35
    px(g, '#ffd040', x + 2, y + 16, 12, 1)
    px(g, '#fff2a0', x + 4, y + 16, 8, 1)
    g.globalAlpha = 1
  }
  // weapon sparkles circling the hand, more of them per tier from 3
  if (w >= 3) {
    const n = w - 2
    for (let i = 0; i < n; i++) {
      const a = (tick + seed) / 4 + (i * Math.PI * 2) / n
      if ((tick + i * 3 + seed) % 6 < 4) P(WEAPON_GLOW[w - 1], 13 + Math.round(Math.cos(a) * 3), 6 + Math.round(Math.sin(a) * 3))
    }
  }
  // armor: each level reshapes the body
  //   1 leather: a strap across the chest with a buckle
  //   2 chain: mail rings, a mail sleeve and a fringe below the belt
  //   3 steel plate: big round shoulder guards, a gauntlet and a shine on the breastplate
  //   4 gold plate: spiked shoulder guards, thigh plates, a gem and a shine running down
  if (armor >= 1) {
    const [m, d] = ARMOR_COLORS[armor]
    if (armor === 1) {
      for (const [dx, dy] of [[5, 7], [6, 8], [7, 9], [8, 10]]) P('#4a2e16', dx, dy)
      P('#d4a73a', 7, 9)
    }
    if (armor === 2) {
      for (const [dx, dy] of [[5, 8], [9, 8], [6, 9], [10, 9], [5, 10], [9, 10], [11, 8]]) P(d, dx, dy)
      P(m, 12, 9)
      P(d, 5, 12, 1, 1), P(d, 7, 12, 1, 1), P(d, 9, 12, 1, 1)
    }
    if (armor >= 3) {
      const sh = armor >= 4 ? '#fff6c0' : '#ffffff'
      // back shoulder, then the front one, rounded and overhanging the arm
      P(d, 3, 7, 3, 2)
      P(m, 4, 6, 2, 1)
      P(d, 9, 7, 4, 3)
      P(m, 10, 6, 3, 1)
      P(m, 9, 7, 4, 1)
      P(sh, 11, 6)
      P(d, 12, 9)
      P(sh, 6, 8, 1, 2)
      if (armor >= 4) {
        P(m, 11, 5), P(m, 12, 4), P(m, 4, 5), P(m, 4, 4)
        P(d, 4, 12, 3, 1), P(d, 8, 12, 3, 1)
        P('#ff3a5a', 7, 9)
        const k = (tick + seed) % 20
        if (k < 4) P('#fff6c0', 5 + k, 8 + k, 2, 1)
      }
    }
  }
  // helmet: each level is a different helm
  //   1 leather cap with a brim and an ear flap
  //   2 iron helm: a taller dome, a riveted band and a nose guard
  //   3 steel great helm: a closed visor with an eye slit, and a plume flowing back
  //   4 gold horned helm: two curling horns, a crest and a gem
  if (helm >= 1) {
    const [m, d] = HELM_COLORS[helm]
    const crown = hero.kind === 'bot'
    if (helm === 1) {
      P(d, 10, 2, 3, 1)
      P(d, 4, 3, 1, 2)
      P(shade(m, 0.25), 6, 1, 4, 1)
    }
    if (helm === 2) {
      if (!crown) P(m, 6, -1, 4, 1)
      P(d, 4, 2, 8, 1)
      P('#ffffff', 5, 2), P('#ffffff', 8, 2), P('#ffffff', 11, 2)
      P(m, 4, 3, 1, 2)
      P(d, 11, 3, 1, 2)
    }
    if (helm === 3) {
      P(m, 4, 3, 8, 3)
      P(d, 4, 5, 8, 1)
      P('#120e18', 7, 4, 5, 1)
      if (tick % 24 < 20) P('#ffffff', 10, 4)
      P(d, 10, 5), P(d, 8, 5)
      if (!crown) {
        P(d, 7, -1, 3, 1)
        const sway = tick % 12 < 6 ? 0 : 1
        P('#d83a3a', 6, -2, 3, 1)
        P('#d83a3a', 3 - sway, -1, 4, 1)
        P('#a82a2a', 2 - sway, 0, 2, 1)
        P('#a82a2a', 2 - sway, 1, 1, 1)
      }
    }
    if (helm >= 4) {
      P(d, 4, 2, 8, 1)
      P(m, 4, 3, 1, 3)
      P(d, 11, 3, 1, 1)
      // horns: one at the back, one at the front, curling up
      const horn = '#f4ecd0'
      P(horn, 3, 1), P(horn, 2, 0), P(horn, 2, -1), P(horn, 3, -2)
      P(horn, 12, 1), P(horn, 13, 0), P(horn, 13, -1), P(horn, 12, -2)
      if (!crown) P(m, 7, -1, 2, 1), P(m, 7, -2, 1, 1), P(shade(m, 0.4), 8, -1)
      P(tick % 12 < 6 ? '#ff3a5a' : '#ff8aa0', 8, 1)
    }
  }
  // promotion marks in front: the paladin's halo, the ranger's hawk
  if (promoted(hero)) {
    const cid = classOf(hero).id
    if (cid === 'knight' && !(helm >= 3)) {
      if (tick % 12 < 9) P('#ffe680', 5, -3, 6, 1), P('#fff6c0', 6, -3, 4, 1)
    } else if (cid === 'knight') P('#ffe680', 13, -4, 1, 1)
    if (cid === 'archer') {
      const flap = tick % 16 < 3 ? -1 : 0
      P('#8a5a2a', 2, 5, 3, 1)
      P('#6a4020', 1, 4 + flap, 3, 1)
      P('#c8a070', 4, 4)
      P('#ffd040', 5, 4)
      P('#1d1b26', 4, 4)
    }
  }
  // the holidays: a red hat with a white trim (not over a great helm or a crown)
  if (holiday() && helm < 3 && hero.kind !== 'bot') {
    P('#ffffff', 4, 1, 8, 1)
    P('#d8302a', 5, -1, 6, 2)
    P('#d8302a', 4, -2, 4, 1)
    P('#d8302a', 3, -1, 1, 1)
    P('#ffffff', 2, -1, 2, 2)
  }
  // pouch: a gold bag on the belt that glints, and spills a coin now and then at level 3
  if (pouch > 0) {
    P('#7a5530', 9, 11, 2, 2)
    P('#ffd040', pouch >= 2 && tick % 10 < 2 ? 10 : 9, 11)
    if (pouch >= 3 && (tick + seed) % 24 < 6) P('#ffd040', 11, 13 - ((tick + seed) % 24 < 3 ? 1 : 0))
  }
}

/** Weapons are a few strokes from the hand at (12, 9) of the sprite. Each tier changes the metal
 *  (steel, mithril, emerald, gold, arcane) and the shape: wider guards, broader blades, prongs,
 *  spikes, and a longer weapon at tier 5. */
function drawWeapon(g, cls, x, y, swing, flip, layer, tier = 0) {
  const X = (dx) => (flip ? x + 15 - dx : x + dx)
  const p = (col, dx, dy, w = 1, h = 1) => px(g, col, flip ? X(dx) - w + 1 : X(dx), y + dy, w, h)
  const M = tier ? WEAPON_GLOW[tier - 1] : '#d8dce6'
  const D = shade(M, -0.35)
  const gold = '#d4a73a'
  const long = tier >= 5 ? 2 : 0
  if (cls === 'knight') {
    if (layer === 'back') {
      // the shield grows: a boss at 2, a cross at 3, a gold rim and kite shape at 4
      const big = tier >= 4 ? 1 : 0
      p(tier >= 4 ? gold : '#6b6f7a', 0, 7, 5 + big, 6 + big)
      p('#8b919e', 1, 8, 3 + big, 4 + big)
      if (tier >= 4) p('#8b919e', 2, 13, 2, 1)
      if (tier >= 2) p(M, 2, 9, 1, 2)
      if (tier >= 3) p(M, 1, 9, 3, 1), p(M, 2, 8, 1, 3)
      return
    }
    const broad = tier >= 3
    if (swing === 'strike') {
      p(M, 13, 9, 8 + long, 1)
      if (broad) p(D, 13, 10, 8 + long, 1)
      p('#ffffff', 14, 8, 6 + long, 1)
      p(gold, 12, tier >= 2 ? 7 : 8, 1, tier >= 2 ? 5 : 3)
    } else if (swing === 'up') {
      for (let k = 0; k < 7 + long; k++) {
        p(M, 11 - Math.floor(k / 2), 8 - k)
        if (broad) p(D, 12 - Math.floor(k / 2), 8 - k)
      }
      p(gold, tier >= 2 ? 10 : 11, 9, tier >= 2 ? 5 : 3, 1)
    } else {
      p(M, 13, 2 - long, 1, 7 + long)
      if (broad) p(D, 14, 3 - long, 1, 6 + long)
      if (tier >= 2) p('#ffffff', 13, 3 - long, 1, 2)
      if (tier >= 4) p(M, 13, 1 - long), p('#ffffff', 13, 0 - long)
      p(gold, tier >= 2 ? 11 : 12, 9, tier >= 2 ? 5 : 3, 1)
      if (tier >= 4) p('#ff3a5a', 13, 9)
      p('#6b4a2a', 13, 10, 1, 2)
      if (tier >= 2) p(gold, 13, 12)
    }
  } else if (cls === 'mage') {
    if (layer === 'back') return
    const lean = swing === 'strike' ? 2 : swing === 'up' ? -1 : 0
    const wood = tier >= 4 ? '#a8803a' : '#7a5530'
    for (let k = 0; k < 14; k++) p(wood, 13 + (k < 5 ? Math.round((lean * (5 - k)) / 5) : 0), 1 + k)
    const glow = swing === 'strike' ? '#fff2a0' : tier ? (tick % 4 < 2 ? M : '#ffffff') : tick % 4 < 2 ? '#ff7a30' : '#ffa040'
    // tier 2: a forked head holding the orb; 3: the orb becomes a tall crystal;
    // 4: two small crystals float beside it; 5: a ring of light around it
    if (tier >= 2) p(wood, 11 + lean, 0, 1, 2), p(wood, 15 + lean, 0, 1, 2), p(wood, 12 + lean, 1, 3, 1)
    if (tier >= 3) {
      p(glow, 13 + lean, -3, 1, 5)
      p(glow, 12 + lean, -2, 3, 3)
      p('#ffffff', 13 + lean, -2)
    } else p(glow, 12 + lean, -1, 3, 3)
    if (tier >= 4) {
      const bob = tick % 8 < 4 ? 0 : 1
      p(M, 10 + lean, -3 + bob, 1, 2)
      p(M, 16 + lean, -2 - bob, 1, 2)
    }
    if (tier >= 5 && tick % 6 < 4) {
      const a = tick / 3
      p('#ffffff', 13 + lean + Math.round(Math.cos(a) * 4), -1 + Math.round(Math.sin(a) * 3))
    }
  } else if (cls === 'archer') {
    if (layer === 'back') {
      // a quiver with more arrows as the bow improves
      p('#7a5530', 2, 7, 2, 6)
      if (tier >= 3) p(gold, 2, 9, 2, 1)
      const tips = 1 + Math.min(2, Math.floor(tier / 2))
      for (let k = 0; k < tips; k++) p(M, 1 + k, 6 - (k % 2), 1, 1)
      return
    }
    const wood = tier >= 4 ? M : '#8a5a2a'
    for (let k = 0; k < 11 + long; k++) p(wood, 14 + (k > 2 && k < 8 + long ? 1 : 0), 4 - Math.floor(long / 2) + k)
    const top = 4 - Math.floor(long / 2)
    const bottom = top + 10 + long
    // tier 2: recurved tips; 3: a grip and string nocks; 4: feathered wings on the limbs
    if (tier >= 2) p(wood, 13, top - 1), p(wood, 13, bottom + 1)
    if (tier >= 3) p(gold, 15, top + 5, 1, 2)
    if (tier >= 4) {
      p('#ffffff', 16, top + 1, 1, 2), p('#ffffff', 17, top, 1, 1)
      p('#ffffff', 16, bottom - 2, 1, 2), p('#ffffff', 17, bottom - 1, 1, 1)
    }
    const pull = swing === 'up' ? 2 : 0
    p(tier ? '#ffffff' : '#e8e4d4', 13 - pull, 5, 1, 9)
    if (swing === 'up') p(M, 11, 9, 5, 1), tier >= 3 && p(M, 16, 8, 1, 3)
  } else if (cls === 'rogue') {
    // tier 2: a longer blade; 3: a second dagger always in the off hand; 4: curved, with a guard
    if (layer === 'back') {
      if (swing === 'strike' || tier >= 3) p(M, 2, 10, 3 + (tier >= 4 ? 1 : 0), 1)
      return
    }
    const reach = swing === 'strike' ? 5 : swing === 'up' ? 0 : 2
    const len = 3 + (tier >= 2 ? 1 : 0) + Math.min(1, long)
    const tip = 13 + reach - 2 + len
    p(tier ? M : '#c9ced8', 13 + reach - 2, 9, len, 1)
    if (tier >= 4) p(M, tip, 8), p(gold, 12, 8, 1, 3)
    p('#7a2a3a', 12, 9, 1, 1)
  } else if (cls === 'cleric') {
    if (layer === 'back') return
    // tier 2: a flanged head; 3: a top spike; 4: a sun disk behind the head; 5: a longer haft
    const head = tier ? M : gold
    if (swing === 'strike') {
      p('#7a5530', 13, 9, 4 + long, 1)
      p(head, 17 + long, 8, 3, 3)
      if (tier >= 2) p(head, 18 + long, 7), p(head, 18 + long, 11)
      if (tier >= 3) p(head, 20 + long, 9)
    } else {
      p('#7a5530', 13, 5 - long, 1, 6 + long)
      const hy = 3 - long
      if (tier >= 4) {
        p(gold, 11, hy - 2, 5, 1), p(gold, 11, hy + 4, 5, 1), p(gold, 10, hy - 1, 1, 5), p(gold, 16, hy - 1, 1, 5)
      }
      p(head, 12, hy, 3, 3)
      p('#fff2a0', 13, hy + 1, 1, 1)
      if (tier >= 2) p(head, 11, hy + 1, 1, 1), p(head, 15, hy + 1, 1, 1)
      if (tier >= 3) p(head, 13, hy - 1, 1, 1)
    }
  }
}

/** A solo hero's monster: a giant one stands twice as tall. */
function drawFoe(g, mon, x, y, opts) {
  if (mon.size !== 2) return drawMonster(g, mon, x, y, opts)
  g.save()
  g.translate(Math.round(x), y - 16)
  g.scale(2, 2)
  drawMonster(g, mon, 0, 0, opts)
  g.restore()
}
function drawMonster(g, mon, x, y, { frozen = false, bar = true } = {}) {
  const def = MONSTERS[mon.type]
  const flash = mon.flash > 0 ? '#ffffff' : mon.state === 'dying' && tick % 2 ? '#ff6a6a' : null
  const bob = frozen ? 0 : mon.state === 'enter' ? (tick % 4 < 2 ? 0 : 1) : tick % 8 < 4 ? 0 : 1
  let rows = def.rows
  if (mon.type === 'bat' && !frozen && tick % 4 < 2) rows = BAT_UP
  // Bats are half height: hover at the hero's chest, bobbing a little.
  const dy = def.fly ? y + 3 + Math.round(Math.sin(tick / 3) * 2) : def.hover ? y - 1 + Math.round(Math.sin(tick / 4) * 1.5) : y + bob
  // an elite one glows red at the edges
  if (mon.size === 1 && !flash && !frozen) {
    const glow = art(`mon-${mon.type}${rows === BAT_UP ? '-up' : ''}`, rows, def.pal, '#ff3a3a')
    const alpha = tick % 10 < 5 ? 0.7 : 0.4
    for (const [dx, d] of [[-1, 0], [1, 0], [0, -1]]) blit(g, glow, x + dx, dy + d, { alpha })
  }
  if (mon.type === 'slime' && !frozen && tick % 6 < 3) {
    // squish
    g.save()
    g.translate(Math.round(x), Math.round(dy) + 16)
    g.scale(1.1, 0.9)
    g.drawImage(art(`mon-${mon.type}`, rows, def.pal, flash), 0, -16)
    g.restore()
  } else {
    blit(g, art(`mon-${mon.type}${rows === BAT_UP ? '-up' : ''}`, rows, def.pal, flash), x, dy, { alpha: frozen ? 0.55 : 1 })
  }
  if (def.weapon && mon.state !== 'dying') {
    const lunge = mon.lunge > 0
    const wx = Math.round(x) + (lunge ? 0 : 2)
    const wy = Math.round(dy) + (lunge ? 7 : 4)
    if (def.weapon === 'axe') {
      px(g, '#6b4a2a', wx + 1, wy, 1, 7)
      px(g, '#9aa0ae', wx - 1, wy, 3, 3)
      px(g, '#d8dce6', wx - 2, wy + 1, 1, 1)
    } else if (def.weapon === 'club') {
      px(g, '#8a5a2a', wx + 1, wy + 1, 2, 6)
      px(g, '#6b4a2a', wx, wy, 3, 3)
    } else if (def.weapon === 'rusty') {
      px(g, '#a89070', wx + 1, wy - 2, 1, 8)
      px(g, '#6b4a2a', wx, wy + 5, 3, 1)
    }
  }
  // hp bar
  if (bar && (mon.state !== 'enter' || mon.x < 100)) {
    const bw = 14
    px(g, '#120e18', x + 1, dy - 4, bw, 3)
    px(g, '#e03a3a', x + 2, dy - 3, Math.max(0, Math.round(((bw - 2) * Math.max(0, mon.hp)) / mon.max)), 1)
  }
}

const FAMILIAR_COLORS = ['#7af0ff', '#ff9af0', '#b0ff7a', '#ffd27a', '#a0a8ff']
function drawFamiliars(g, hero, x, y) {
  const list = hero.familiars ?? []
  list.slice(0, 3).forEach((f, i) => {
    const col = FAMILIAR_COLORS[hash(f.role ?? f.id) % FAMILIAR_COLORS.length]
    const fx = x - 6 + i * 7
    const fy = y - 6 + Math.round(Math.sin((tick + i * 5) / 3) * 2)
    g.globalAlpha = 0.35
    px(g, col, fx - 1, fy - 1, 5, 5)
    g.globalAlpha = 1
    px(g, col, fx, fy, 3, 3)
    px(g, '#ffffff', fx + 1, fy + 1)
  })
  if (list.length > 3) text(g, `+${list.length - 3}`, x + 15, y - 7, '#ffffff')
}

function campfire(g, x, y, t) {
  px(g, '#6b4a2a', x - 5, y + 2, 12, 2)
  px(g, '#5a3a22', x - 3, y + 1, 8, 2)
  const f = t % 3
  g.globalAlpha = 0.14 + (f === 1 ? 0.04 : 0)
  px(g, '#ffb040', x - 16, y - 12, 34, 20)
  g.globalAlpha = 0.1
  px(g, '#ffb040', x - 24, y - 6, 50, 14)
  g.globalAlpha = 1
  const flames = [
    [[0, -6, 2, 7], [-2, -3, 2, 4], [3, -4, 2, 5]],
    [[1, -7, 2, 8], [-2, -4, 2, 5], [3, -3, 2, 4]],
    [[0, -5, 2, 6], [-1, -4, 2, 5], [3, -5, 2, 6]]
  ][f]
  for (const [dx, dy, w, h] of flames) px(g, '#ff6a2a', x + dx, y + dy, w, h)
  px(g, '#ffd040', x, y - 3 + (f === 1 ? -1 : 0), 2, 4)
  px(g, '#fff4c0', x, y - 1, 2, 2)
}

// ---- per-hero simulation ----------------------------------------------------------------------
const sims = new Map()
function simOf(hero) {
  let s = sims.get(hero.id)
  if (!s) {
    s = { id: hero.id, mon: null, spawnIn: rand(2, 10), t: rand(0, 10), heroDX: 0, proj: [], fx: [], nums: [], lvlUp: 0, heroHit: 0, state: hero.state, doneAt: 0, charge: 0, power: 0, call: null }
    sims.set(hero.id, s)
  }
  return s
}

/** What the hero is really doing picks the monster: the tool, the file it edits, the command it runs. */
function monsterFor(hero) {
  const tool = (hero.tool ?? sims.get(hero.id)?.lastTool ?? '').toLowerCase()
  const input = (hero.tool ? hero.toolInput : sims.get(hero.id)?.lastInput) ?? ''
  if (/^mcp/.test(tool)) return 'eye'
  if (/web|fetch|browser|url|http|navigate/.test(tool)) return 'bat'
  if (/bash|shell|exec|command|terminal/.test(tool)) {
    const cmd = input.replace(/^(?:cd\s+\S+\s*(?:&&|;)\s*)+/, '')
    if (/\b(?:test|tests|jest|vitest|pytest|playwright|rspec|tsc|lint|eslint|check)\b/i.test(cmd)) return 'mimic'
    if (/^(?:git|gh)\b/.test(cmd)) return 'wolf'
    if (/\b(?:build|install|make|docker|cargo|gradle|webpack|vite|xcodebuild|compile)\b/i.test(cmd)) return 'treant'
    return 'skeleton'
  }
  if (/grep|glob|search|find/.test(tool) && !/replace/.test(tool)) return 'spider'
  if (/edit|write|patch|replace|create|notebook/.test(tool)) {
    if (/\.(?:md|mdx|txt|rst|adoc)$/i.test(input)) return 'mushroom'
    if (/\.(?:json|ya?ml|toml|ini|env|lock|conf)$/i.test(input)) return 'beetle'
    return /write|create/.test(tool) ? 'golem' : 'orc'
  }
  if (/task|agent/.test(tool)) return 'goblin'
  if (/read|view|list|^ls/.test(tool)) return 'slime'
  return 'ghost'
}

// ---- real work drives the fight: a tool call is an attack, changed lines are its force ---------
/** The most attacks a hero saves up, so a burst of calls does not play out long after it. */
const CHARGE_MAX = 6
const workDmg = (lines) => (lines > 0 ? Math.ceil(Math.log2(1 + lines)) : 0)
const ELITE_LINES = 150
const GIANT_LINES = 500
/** 0 plain, 1 elite, 2 giant: by how many lines wait to be committed. */
const sizeFor = (open) => (open >= GIANT_LINES ? 2 : open >= ELITE_LINES ? 1 : 0)
const charge = (sim) => (sim.charge = Math.min(CHARGE_MAX, sim.charge + 1))
/** Spends one saved attack; the lines written since the last one go into it. */
function spend(sim) {
  if (sim.charge > 0) sim.charge--
  const lines = sim.power
  sim.power = 0
  return { dmg: 1 + workDmg(lines), big: lines >= 50 }
}
/** Runs one attack from wind-up to rest, then stays at rest until `ready` lets the next one start. */
function advance(s, cycle, idle, ready) {
  s.ph ??= idle
  if (s.ph !== idle) s.ph = (s.ph + 1) % cycle
  else if (ready()) s.ph = cycle - 3
  return s.ph
}

const workSeen = new Map()
/** Compares a snapshot with the one before it: new tool calls, new lines, new commits. */
function noteActivity(heroes, now) {
  for (const h of heroes) {
    const sim = simOf(h)
    if (h.state !== 'working') {
      sim.call = h.call
      sim.workingSince = 0
      sim.charge = 0
      continue
    }
    sim.workingSince ||= now
    if (h.tool) {
      sim.lastTool = h.tool
      sim.lastInput = h.toolInput
    }
    if (h.call) {
      if (h.call !== sim.call) charge(sim)
      sim.toolSeen = true
    } else if (!sim.toolSeen && now - sim.workingSince > 30000) charge(sim) // an agent that never reports its tools
    sim.call = h.call
  }
  const byPath = new Map()
  for (const h of heroes) if (h.path && h.work) byPath.set(h.path, [...(byPath.get(h.path) ?? []), h])
  for (const [path, all] of byPath) {
    const work = all[0].work
    const was = workSeen.get(path)
    workSeen.set(path, work)
    if (!was) continue
    // several heroes in one folder: the credit goes to whoever is writing, else to whoever works
    const busy = all.filter((h) => h.state === 'working')
    const writing = busy.filter((h) => /edit|write|patch|replace|create|notebook|bash|shell|exec|command/i.test(simOf(h).lastTool ?? ''))
    const who = writing.length ? writing : busy.length ? busy : all.filter((h) => h.state !== 'asleep').slice(0, 1)
    if (!who.length) continue
    const added = work.lines - was.lines
    if (added > 0) {
      for (const h of who) {
        const share = Math.max(1, Math.round(added / who.length))
        const day = dayOf(h.id)
        day.lines = (day.lines ?? 0) + share
        if (h.state !== 'working') continue
        const sim = simOf(h)
        sim.power += share
        if (!sim.charge) charge(sim)
      }
      statsDirty = true
    }
    if (work.commits > was.commits && work.commit !== was.commit) openChest(who[0], work.commits - was.commits, was.open)
  }
}
/** A commit opens a treasure chest: gold for the hero, more for a bigger change. */
function openChest(hero, commits, lines) {
  const gold = 10 * commits + Math.min(40, Math.round(lines / 10))
  const st = statOf(hero.id)
  st.gold += gold
  const day = dayOf(hero.id)
  day.commits = (day.commits ?? 0) + commits
  statsDirty = true
  simOf(hero).chest = { life: 40, gold }
}
/** The chest over a hero's head, and what was in it. */
function drawChest(g, hero, x, y) {
  const c = simOf(hero).chest
  if (!c) return
  const open = c.life < 32
  blit(g, art(open ? 'chest-open' : 'chest-shut', open ? CHEST_OPEN : CHEST_SHUT, CHEST_PAL), x + 2, y - 9)
  if (open) {
    for (let i = 0; i < 4; i++) px(g, i % 2 ? '#fff2a0' : '#ffd040', x + 3 + i * 3, y - 10 - ((tick * 2 + i * 3) % 7), 1, 1)
    text(g, c.life > 16 ? 'COMMIT!' : `+${c.gold}G`, Math.max(VIEW.x + 2, x - 5), y - 20, '#ffd040')
  }
  if (--c.life <= 0) simOf(hero).chest = null
}

function viewOf(hero, sim) {
  switch (hero.state) {
    case 'working': return 'battle'
    case 'monitoring': return 'guard'
    case 'waiting': return 'wait'
    case 'blocked': return 'down'
    case 'done': return sim.doneAt && Date.now() - sim.doneAt < VICTORY_MS ? 'victory' : 'camp'
    case 'asleep': return 'sleep'
    default: return 'camp'
  }
}

function burst(sim, x, y, colors, n, { up = 1, speed = 1 } = {}) {
  for (let i = 0; i < n; i++) {
    sim.fx.push({
      x, y,
      vx: (Math.random() - 0.5) * 2.4 * speed,
      vy: (-Math.random() * 1.8 - 0.3) * up * speed,
      life: rand(6, 12),
      color: colors[i % colors.length]
    })
  }
}

function hit(sim, hero, dmg, crit) {
  const mon = sim.mon
  if (!mon || mon.state !== 'fight') return
  const big = crit
  ;({ dmg, crit } = boost(sim.id, dmg, false))
  crit ||= big
  mon.hp -= dmg
  mon.flash = 2
  mon.kx = 3
  sim.nums.push({ text: crit ? `${dmg}!` : `${dmg}`, x: mon.x + 5, y: 38, life: 12, color: crit ? '#ffd040' : '#ffffff' })
  burst(sim, mon.x + 6, 50, ['#ffffff', '#ffe08a'], crit ? 7 : 4)
  if (mon.hp <= 0) {
    mon.state = 'dying'
    mon.t = 0
  }
}

/** Where in its cycle an attack ends and the hero waits for the next call. */
const SOLO_REST = 5
function stepBattle(sim, hero) {
  const cls = classOf(hero)
  if (!sim.mon) {
    if (--sim.spawnIn <= 0) {
      const size = sizeFor(hero.work?.open ?? 0)
      const type = size === 2 && Math.random() < 0.4 ? 'dragon' : monsterFor(hero)
      const def = MONSTERS[type]
      const lvl = levelOf(statOf(hero.id).xp)
      const hp = (rand(def.hp[0], def.hp[1]) + Math.floor(lvl / 3)) * (size + 1)
      sim.mon = { type, size, hp, max: hp, x: (sim.w ?? W) + 4, state: 'enter', t: 0, flash: 0, kx: 0, lunge: 0, atkIn: rand(2, 4) }
    }
    sim.heroDX = 0
    return
  }
  const mon = sim.mon
  if (mon.flash > 0) mon.flash--
  if (mon.kx > 0) mon.kx--
  if (mon.state !== 'fight') {
    sim.heroDX = Math.max(0, sim.heroDX - 6)
    sim.swing = 'rest'
  }
  if (mon.state === 'enter') {
    mon.x -= Math.max(1.5, (mon.x - 74) / 14)
    if (mon.x <= 74) {
      mon.x = 74
      mon.state = 'fight'
    }
    return
  }
  if (mon.state === 'dying') {
    mon.t++
    if (mon.t === 8) {
      burst(sim, mon.x + 7, 52, ['#cfc8d8', '#9a94a8', '#ffffff'], 10, { speed: 0.8 })
      const st = statOf(hero.id)
      const before = levelOf(st.xp)
      const gold = rand(2, 6) + before + 5 * (mon.size ?? 0) + gearLv(hero.id, 'pouch') + hallLv('vault')
      recordKill(hero.id, mon.type, { fx: sim, x: mon.x + 2, y: 40 })
      st.kills++
      st.xp += xpGain(hero.id, mon.max * 2)
      st.gold += gold
      statsDirty = true
      sim.nums.push({ text: `+${gold}G`, x: mon.x + 2, y: 40, life: 16, color: '#ffd040' })
      burst(sim, mon.x + 7, 54, ['#ffd040', '#fff2a0'], 5, { up: 1.4 })
      promoFx(before, levelOf(st.xp), sim, HERO_X, 44)
      if (levelOf(st.xp) > before) {
        sim.lvlUp = 24
        burst(sim, HERO_X + 8, 50, ['#6ad0ff', '#ffffff', '#ffd040'], 14, { up: 1.5 })
      }
      sim.mon = null
      sim.spawnIn = rand(6, 14)
    }
    return
  }
  // fight: one attack per tool call; between calls the hero stands ready in front of the monster
  sim.t++
  const cycle = speedOf(hero.id, cls)
  const dist = Math.max(0, Math.round(mon.x - 12 - HERO_X))
  const was = sim.ph
  const phase = advance(sim, cycle, SOLO_REST, () => sim.charge > 0 && (cls.ranged || sim.heroDX >= dist))
  if (phase === 0) sim.load = spend(sim)
  if (!cls.ranged) {
    // run up to the monster once, then stand there and keep hitting
    const m = meleeStance(sim.heroDX, dist, phase, cycle)
    sim.heroDX = m.dx
    sim.swing = m.swing
    sim.moving = m.moving
    if (m.strike) {
      hit(sim, hero, sim.load.dmg, sim.load.big)
      if (cls.id === 'rogue') setTimeout(() => hit(sim, hero, 1, false), 120)
    }
  } else {
    sim.heroDX = phase >= cycle - 4 ? -1 : 0
    if (phase === 0) {
      if (cls.ranged === 'holy') {
        sim.fx.push({ pillar: true, x: mon.x + 4, life: 8, tier: gearLv(hero.id, 'weapon') })
      } else {
        sim.proj.push({ ...sim.load, tier: gearLv(hero.id, 'weapon'), kind: cls.ranged, x: HERO_X + 15, y: cls.ranged === 'fire' ? 44 : 53, vx: cls.ranged === 'fire' ? 3 : 5 })
      }
    }
    if (cls.ranged === 'holy' && phase === 4) hit(sim, hero, sim.load.dmg, sim.load.big)
  }
  // familiars chip in with every attack
  if ((hero.familiars ?? []).length && phase === 3 && was !== 3) {
    sim.proj.push({ kind: 'spark', x: HERO_X + 2, y: 40, vx: 4, color: FAMILIAR_COLORS[sim.t % FAMILIAR_COLORS.length] })
  }
  // and the monster swings back after a few of them
  if (phase === SOLO_REST && was !== undefined && was !== SOLO_REST && --mon.atkIn <= 0) {
    mon.lunge = 6
    mon.atkIn = rand(2, 4)
  }
  if (mon.lunge > 0) {
    mon.lunge--
    if (mon.lunge === 3) {
      if (blocks(hero.id)) {
        sim.nums.push({ text: 'BLOCK', x: HERO_X + sim.heroDX + 2, y: 36, life: 10, color: '#c8d0de' })
        burst(sim, HERO_X + sim.heroDX + 14, 50, ['#ffffff', '#c8d0de'], 4)
      } else {
        sim.heroHit = 3
        burst(sim, HERO_X + sim.heroDX + 12, 50, ['#ff6a6a'], 3)
      }
    }
  }
}

function stepFx(sim) {
  stepProjectiles(sim)
  stepParticles(sim)
}

function stepProjectiles(sim) {
  for (const p of sim.proj) {
    p.x += p.vx
    if (sim.mon && sim.mon.state === 'fight' && p.x >= sim.mon.x + 3) {
      p.done = true
      if (p.kind === 'spark') hit(sim, null, 1, false)
      else {
        hit(sim, null, p.dmg ?? 1, p.big)
        if (p.kind === 'fire') burst(sim, p.x, p.y, ['#ff6a2a', '#ffd040'], 8)
      }
    } else if (p.x > (sim.w ?? W)) p.done = true
  }
  sim.proj = sim.proj.filter((p) => !p.done)
}

function stepParticles(sim) {
  for (const f of sim.fx) {
    f.life--
    if (!f.pillar) {
      f.x += f.vx
      f.y += f.vy
      f.vy += 0.25
    }
  }
  sim.fx = sim.fx.filter((f) => f.life > 0)
  for (const n of sim.nums) {
    n.life--
    n.y -= 0.6
  }
  sim.nums = sim.nums.filter((n) => n.life > 0)
  if (sim.lvlUp > 0) sim.lvlUp--
  if (sim.heroHit > 0) sim.heroHit--
}

function drawFx(g, sim) {
  for (const p of sim.proj) {
    const M = p.tier ? WEAPON_GLOW[p.tier - 1] : null
    if (p.kind === 'fire') {
      // bigger and recolored with each weapon tier from 2
      const big = p.tier >= 4 ? 1 : 0
      px(g, p.tier >= 2 ? M : '#ff6a2a', p.x - 2 - big, p.y - 1 - big, 4 + big * 2, 3 + big * 2)
      px(g, p.tier >= 2 ? '#ffffff' : '#ffd040', p.x, p.y, 2, 1)
      px(g, p.tier >= 2 ? M : '#ff9a4a', p.x - 4 - big, p.y, 2, 1)
      if (p.tier >= 3) px(g, M, p.x - 7, p.y, 2, 1)
    } else if (p.kind === 'arrow') {
      px(g, '#c9a46a', p.x - 6, p.y, 6, 1)
      px(g, M ?? '#d8dce6', p.x, p.y - 1, 1, 3)
      px(g, '#ffffff', p.x - 7, p.y - 1, 1, 3)
      if (p.tier >= 3) px(g, M, p.x - 10, p.y, 3, 1)
    } else {
      px(g, p.color, p.x, p.y, 2, 2)
    }
  }
  for (const f of sim.fx) {
    if (f.pillar) {
      g.globalAlpha = f.life / 10
      const wide = f.tier >= 4 ? 2 : 0
      px(g, f.tier >= 2 ? WEAPON_GLOW[f.tier - 1] : '#fff2a0', f.x - wide, f.top ?? 0, 8 + wide * 2, 60)
      px(g, '#ffffff', f.x + 2, f.top ?? 0, 4, 60)
      g.globalAlpha = 1
    } else px(g, f.color, f.x, f.y, 1, 1)
  }
  for (const n of sim.nums) text(g, n.text, n.x, n.y, n.color)
  if (sim.lvlUp > 0 && tick % 4 < 3) text(g, 'LEVEL UP', 44, VIEW.y + 3, '#6ad0ff')
}

// ---- scenes -----------------------------------------------------------------------------------
function drawScene(card) {
  const { g, hero, party } = card
  const sim = simOf(hero)
  const theme = themeOf(party)
  const view = viewOf(hero, sim)
  const night = view === 'camp' || view === 'sleep'
  const cw = fitWidth(card.canvas, VIEW.w)
  if (card.canvas.width !== cw) {
    card.canvas.width = cw
    g.imageSmoothingEnabled = false
  }
  const w = cw + VIEW.x
  sim.w = w
  g.setTransform(1, 0, 0, 1, -VIEW.x, -VIEW.y)
  g.drawImage(background(theme, night, w), 0, 0)
  ambience(g, theme, night, tick, w)
  const heroY = FEET - 16

  if (view === 'battle') {
    stepBattle(sim, hero)
    stepFx(sim)
    const cls = classOf(hero)
    if (sim.mon) {
      const mx = sim.mon.x + (sim.mon.kx > 0 ? 2 : 0) - (sim.mon.lunge > 2 ? 6 : 0)
      drawFoe(g, sim.mon, mx, heroY)
    }
    const cycle = speedOf(hero.id, cls)
    const phase = sim.ph ?? SOLO_REST
    const fighting = sim.mon && sim.mon.state === 'fight'
    const swing = !fighting ? 'rest' : cls.ranged ? (phase >= cycle - 4 ? 'up' : phase < 2 ? 'strike' : 'rest') : sim.swing ?? 'rest'
    const walking = !sim.mon || sim.mon.state === 'enter' || (fighting && !cls.ranged && sim.moving) || (!fighting && sim.heroDX > 0)
    const pose = walking && tick % 6 < 3 ? 'step' : 'stand'
    drawHero(g, hero, HERO_X + sim.heroDX - (sim.heroHit > 0 ? 2 : 0), heroY + (tick % 12 < 6 && !walking ? 0 : 0), pose, {
      weapon: swing,
      flash: sim.heroHit > 1 ? '#ff8080' : null
    })
    drawFamiliars(g, hero, HERO_X, heroY)
    drawFx(g, sim)
  } else if (view === 'guard') {
    stepFx(sim)
    const flip = Math.floor(tick / 18) % 2 === 1
    drawHero(g, hero, HERO_X + 10, heroY, 'stand', { flip })
    drawFamiliars(g, hero, HERO_X + 10, heroY)
    const dots = '.'.repeat(1 + (Math.floor(tick / 4) % 3))
    text(g, dots, HERO_X + 14, heroY - 9, '#ffffff')
    drawFx(g, sim)
  } else if (view === 'wait') {
    if (sim.mon && sim.mon.state !== 'dying') drawFoe(g, sim.mon, sim.mon.x, heroY, { frozen: true })
    drawHero(g, hero, HERO_X, heroY, 'stand')
    const bob = Math.round(Math.sin(tick / 2) * 1.5)
    px(g, '#120e18', HERO_X + 4, heroY - 14 + bob, 9, 9)
    px(g, '#ffb43a', HERO_X + 5, heroY - 13 + bob, 7, 7)
    text(g, '?', HERO_X + 7, heroY - 12 + bob, '#120e18', null)
  } else if (view === 'down') {
    g.globalAlpha = 0.18 + (tick % 6 < 3 ? 0.1 : 0)
    px(g, '#a00000', 0, 0, w, H)
    g.globalAlpha = 1
    g.imageSmoothingEnabled = false
    const king = art('king', KING.rows, KING.pal, tick % 36 === 0 ? '#ffffff' : null)
    const kb = tick % 8 < 4 ? 0 : 1
    g.drawImage(king, 64, FEET - 32 + kb, king.width * 2, king.height * 2)
    px(g, '#4a2a6a', 62, FEET - 14 + kb, 3, 10)
    px(g, '#9aa0ae', 58, FEET - 30 + kb, 2, 18)
    g.save()
    g.translate(HERO_X - 2, FEET + 1)
    g.rotate(-Math.PI / 2)
    drawHero(g, hero, 0, 0, 'stand', { flash: tick % 12 < 2 ? '#ff8080' : null })
    g.restore()
    if (tick % 6 < 4) {
      px(g, '#120e18', HERO_X + 2, 36, 7, 9)
      px(g, '#ff3a3a', HERO_X + 3, 37, 5, 7)
      text(g, '!', HERO_X + 4, 38, '#ffffff', null)
    }
  } else if (view === 'victory') {
    const open = Date.now() - sim.doneAt > 1200
    blit(g, art(open ? 'chest-open' : 'chest-shut', open ? CHEST_OPEN : CHEST_SHUT, CHEST_PAL), 62, FEET - 7)
    if (open && tick % 3 === 0) burst(sim, 68, FEET - 7, ['#ffd040', '#fff2a0', '#ffffff'], 2, { up: 1.3, speed: 0.8 })
    stepFx(sim)
    const jump = Math.max(0, Math.round(Math.sin(tick / 2) * 4))
    drawHero(g, hero, HERO_X + 6, heroY - jump, tick % 8 < 4 ? 'cheer' : 'stand', { weapon: 'up' })
    drawFamiliars(g, hero, HERO_X + 6, heroY)
    drawFx(g, sim)
    text(g, 'CLEAR!', 48, VIEW.y + 3, '#ffd040')
  } else {
    // camp or sleep: night, a tent and a fire
    blit(g, art('tent', TENT, TENT_PAL), 84, FEET - 15)
    if (view === 'camp') campfire(g, 62, FEET - 2, tick)
    else {
      px(g, '#3a2a1a', 57, FEET, 12, 2)
      if (tick % 10 < 5) px(g, '#8a8a9a', 62, FEET - 4 - (tick % 5), 1, 1)
    }
    drawHero(g, hero, HERO_X + 10, heroY, 'sit')
    if (view === 'sleep' || hero.state === 'idle') {
      const z = Math.floor(tick / 5) % 3
      text(g, 'Z', HERO_X + 22 + z * 2, heroY - 4 - z * 4, '#c8d4ff')
    }
    if (view === 'camp') {
      for (let i = 0; i < 2; i++) {
        const k = (tick + i * 9) % 18
        px(g, '#9a94a8', 62 + Math.round(Math.sin((tick + i * 7) / 3)), FEET - 10 - k, 1, 1)
      }
    }
  }
  drawChest(g, hero, HERO_X + (view === 'battle' ? sim.heroDX : 8), heroY)
  if (view !== 'down') seasonFx(g, 0, VIEW.y, w, H - VIEW.y, hash(hero.id) % 997)
  if (view !== 'battle' && sim.mon && view !== 'wait') sim.mon = null
}

// ---- alliances: every hero at work at once, whichever bot or project, fights one boss together --------------
const raids = new Map()
/** Logical width of a raid scene for this many heroes (commanders included). */
const raidWidth = (n) => 104 + 20 * n
const RAID_TOP = 14
/** Frames between the alliance's shared attacks. */
const RAID_BEAT = 14
/** Where in the beat it pauses until someone makes another tool call. */
const RAID_REST = 9
const RAID_H = 54

function raidOf(party) {
  let r = raids.get(party.id)
  if (!r) raids.set(party.id, (r = { boss: null, spawnIn: 4, t: 0, members: new Map(), proj: [], fx: [], nums: [], wave: null, victory: 0, w: 0 }))
  return r
}

/** Where member i stands: two staggered rows so a big party still fits. */
function raidSpot(i, commanders) {
  const x = 8 + (commanders.length ? commanders.length * 14 + 2 : 0) + i * 18
  const y = FEET - 16 - (i % 2 ? 6 : 0)
  return { x, y }
}

function bossFor(members) {
  const votes = {}
  for (const h of members) votes[monsterFor(h)] = (votes[monsterFor(h)] ?? 0) + 1
  return Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0]
}

function raidHit(r, dmg, crit, x, id) {
  const boss = r.boss
  if (!boss || boss.state !== 'fight') return
  const big = crit
  ;({ dmg, crit } = boost(id, dmg, false))
  crit ||= big
  boss.hp -= dmg
  boss.flash = 2
  boss.kx = 2
  r.nums.push({ text: crit ? `${dmg}!` : `${dmg}`, x: boss.x + 8 + rand(-6, 10), y: RAID_TOP + 18 + rand(0, 6), life: 12, color: crit ? '#ffd040' : '#ffffff' })
  burst(r, x ?? boss.x + 12, FEET - 12 + rand(-6, 4), ['#ffffff', '#ffe08a'], crit ? 6 : 3)
  if (boss.hp <= 0) {
    boss.state = 'dying'
    boss.t = 0
  }
}

function stepRaid(r, members, commanders) {
  const w = r.w
  for (const h of members) if (!r.members.has(h.id)) r.members.set(h.id, { t: rand(0, 12), dx: 0, hit: 0 })
  for (const id of [...r.members.keys()]) if (!members.some((h) => h.id === id)) r.members.delete(id)
  if (r.victory > 0) r.victory--
  const boss = r.boss
  if (!boss) {
    if (--r.spawnIn <= 0) {
      const open = [...new Map(members.map((h) => [h.path ?? h.id, h.work?.open ?? 0])).values()].reduce((a, b) => a + b, 0)
      const size = sizeFor(open)
      const type = size === 2 && Math.random() < 0.4 ? 'dragon' : bossFor(members)
      const def = MONSTERS[type]
      const lvls = members.reduce((a, h) => a + levelOf(statOf(h.id).xp), 0)
      let hp = 0
      for (const _ of members) hp += rand(def.hp[0], def.hp[1]) * 2
      hp = Math.round((hp + lvls) * (1 + size / 2))
      r.boss = { type, size, hp, max: hp, x: w + 4, state: 'enter', t: 0, flash: 0, kx: 0, lunge: 0, atkIn: rand(2, 4) }
    }
    for (const m of r.members.values()) {
      m.dx = Math.max(0, m.dx - 6)
      m.moving = m.dx > 0
      m.swing = 'rest'
    }
  } else {
    if (boss.flash > 0) boss.flash--
    if (boss.kx > 0) boss.kx--
    if (boss.state !== 'fight') for (const m of r.members.values()) {
      m.dx = Math.max(0, m.dx - 6)
      m.moving = m.dx > 0
      m.swing = 'rest'
    }
    if (boss.state === 'enter') {
      boss.x -= Math.max(1.5, (boss.x - r.stand) / 14)
      if (boss.x <= r.stand) {
        boss.x = r.stand
        boss.state = 'fight'
      }
    } else if (boss.state === 'dying') {
      boss.t++
      if (boss.t === 10) {
        burst(r, boss.x + 16, FEET - 14, ['#cfc8d8', '#9a94a8', '#ffffff', '#ffd040'], 24, { speed: 1.4 })
        const share = Math.ceil(boss.max / members.length) + 2
        members.forEach((h, i) => {
          const st = statOf(h.id)
          const before = levelOf(st.xp)
          const gold = rand(4, 8) + before + 5 * (boss.size ?? 0) + gearLv(h.id, 'pouch') + hallLv('vault')
          const spot = raidSpot(i, commanders)
          recordKill(h.id, boss.type, { boss: true, fx: r, x: spot.x, y: spot.y - 6 })
          st.kills++
          st.xp += xpGain(h.id, share * 2)
          st.gold += gold
          const { x, y } = raidSpot(i, commanders)
          r.nums.push({ text: `+${gold}G`, x: x - 1, y: y - 8, life: 18, color: '#ffd040' })
          if (levelOf(st.xp) > before) burst(r, x + 8, y + 6, ['#6ad0ff', '#ffffff'], 10, { up: 1.5 })
          promoFx(before, levelOf(st.xp), r, x, y)
        })
        statsDirty = true
        r.victory = 26
        r.boss = null
        r.spawnIn = rand(14, 22)
      }
    } else {
      // the whole alliance attacks on one beat: blades fall and arrows fly together. Any member's
      // tool call sets it off, so the busier the alliance, the faster it strikes; without calls
      // everyone stands ready.
      let n = 0
      const targets = new Map(members.map((h, i) => [h.id, classOf(h).ranged ? 0 : Math.max(0, Math.round(boss.x - 10 - raidSpot(i, commanders).x - (n++ % 4) * 5))]))
      const was = r.ph
      const phase = advance(r, RAID_BEAT, RAID_REST, () => members.some((h) => simOf(h).charge > 0) && members.every((h) => r.members.get(h.id).dx >= targets.get(h.id) || classOf(h).ranged))
      if (phase === 0 && was !== 0) for (const h of members) r.members.get(h.id).load = spend(simOf(h))
      members.forEach((h, i) => {
        const m = r.members.get(h.id)
        const cls = classOf(h)
        const { x, y } = raidSpot(i, commanders)
        m.t++
        m.phase = phase
        if (!cls.ranged) {
          // melee heroes line up in front of the boss and keep hitting it there
          const ms = meleeStance(m.dx, targets.get(h.id), phase, RAID_BEAT, cls.id === 'rogue' ? 7 : -1)
          m.dx = ms.dx
          m.swing = ms.swing
          m.moving = ms.moving
          const load = phase === 0 ? m.load : null
          if (ms.strike) raidHit(r, load?.dmg ?? 1, load?.big, x + ms.dx + 16, h.id)
        } else m.dx = phase >= RAID_BEAT - 3 ? -1 : 0
        if (phase === 0 && cls.ranged) {
          if (cls.ranged === 'holy') r.fx.push({ pillar: true, x: boss.x + 10 + rand(-4, 4), life: 8, top: RAID_TOP, tier: gearLv(h.id, 'weapon') })
          else r.proj.push({ ...m.load, from: h.id, tier: gearLv(h.id, 'weapon'), kind: cls.ranged, x: x + 15, y: y + (cls.ranged === 'fire' ? 0 : 9), vx: cls.ranged === 'fire' ? 3.5 : cls.ranged === 'arrow' ? 5 : 4 })
        }
        if (cls.ranged === 'holy' && phase === 4) raidHit(r, m.load?.dmg ?? 1, m.load?.big, undefined, h.id)
        if ((h.familiars ?? []).length && phase === 3) r.proj.push({ kind: 'spark', x: x + 2, y: y - 4, vx: 4, color: FAMILIAR_COLORS[m.t % FAMILIAR_COLORS.length] })
      })
      // the commanders's war cry lifts everyone now and then
      if (commanders.length && r.t % 48 === 0) {
        r.nums.push({ text: '+', x: 8, y: FEET - 30, life: 10, color: '#6ad0ff' })
        members.forEach((_, i) => {
          const { x, y } = raidSpot(i, commanders)
          burst(r, x + 8, y + 2, ['#6ad0ff'], 2, { up: 1.2, speed: 0.6 })
        })
      }
      // the boss answers with a shockwave along the ground
      if (phase === RAID_REST && was !== undefined && was !== RAID_REST && --boss.atkIn <= 0 && !r.wave) {
        boss.lunge = 8
        boss.atkIn = rand(2, 4)
        r.wave = { x: boss.x - 2 }
      }
      if (boss.lunge > 0) boss.lunge--
    }
  }
  r.t++
  if (r.wave) {
    r.wave.x -= 3
    members.forEach((h, i) => {
      const { x } = raidSpot(i, commanders)
      const m = r.members.get(h.id)
      if (Math.abs(r.wave.x - (x + m.dx + 8)) < 2) {
        if (blocks(h.id)) r.nums.push({ text: 'BLOCK', x: x + m.dx, y: FEET - 26, life: 10, color: '#c8d0de' })
        else m.hit = 3
      }
    })
    if (r.wave.x < 0) r.wave = null
  }
  for (const m of r.members.values()) if (m.hit > 0) m.hit--
  // projectiles and particles
  for (const p of r.proj) {
    p.x += p.vx
    if (r.boss && r.boss.state === 'fight' && p.x >= r.boss.x + 8) {
      p.done = true
      raidHit(r, p.dmg ?? 1, p.big, p.x, p.kind === 'spark' ? undefined : p.from)
      if (p.kind === 'fire') burst(r, p.x, p.y, ['#ff6a2a', '#ffd040'], 6)
    } else if (p.x > w) p.done = true
  }
  r.proj = r.proj.filter((p) => !p.done)
  stepParticles(r)
}

function drawRaid(card) {
  const { g, party, members, commanders } = card
  const r = raidOf(party)
  const n = members.length + commanders.length
  const w = fitWidth(card.canvas, raidWidth(n))
  if (card.canvas.width !== w) {
    card.canvas.width = w
    g.imageSmoothingEnabled = false
  }
  r.w = w
  r.stand = Math.min(w - 42, raidSpot(members.length - 1, commanders).x + 58)
  stepRaid(r, members, commanders)
  const theme = card.theme ?? themeOf(party)
  g.setTransform(1, 0, 0, 1, 0, -RAID_TOP)
  g.drawImage(background(theme, false, w), 0, 0)
  ambience(g, theme, false, tick, w)

  // boss, twice the size
  const boss = r.boss
  if (boss) {
    const bx = boss.x + (boss.kx > 0 ? 2 : 0) - (boss.lunge > 4 ? 5 : 0)
    g.save()
    g.translate(Math.round(bx), FEET - 32)
    g.scale(2, 2)
    drawMonster(g, boss, 0, 0, { bar: false })
    g.restore()
    const bw = 40
    const bxBar = Math.min(Math.round(boss.x) + 20, w - bw - 4)
    text(g, 'BOSS', bxBar - 18, RAID_TOP + 3, '#ff6a6a')
    px(g, '#120e18', bxBar, RAID_TOP + 3, bw, 5)
    px(g, '#5a1a1a', bxBar + 1, RAID_TOP + 4, bw - 2, 3)
    px(g, '#e03a3a', bxBar + 1, RAID_TOP + 4, Math.max(0, Math.round(((bw - 2) * Math.max(0, boss.hp)) / boss.max)), 3)
  }
  if (r.wave) {
    px(g, '#ffffff', r.wave.x, FEET - 3, 2, 3)
    px(g, '#c8c0d8', r.wave.x + 2, FEET - 2, 3, 2)
    px(g, '#9a94a8', r.wave.x + 5, FEET - 1, 4, 1)
  }

  // the commanders: bots keeping an eye on their desks, each under its own banner
  const spots = new Map()
  commanders.forEach((c, k) => {
    const cx = 4 + k * 14
    spots.set(c.id, { x: cx, y: FEET - 16 })
    if (card.roles.get(c.id) === 'support') {
      // a handoff partner: no banner, a healing glow and a spark now and then
      g.globalAlpha = 0.25 + (tick % 10 < 5 ? 0.1 : 0)
      px(g, '#7affb0', cx + 2, FEET - 18, 12, 18)
      g.globalAlpha = 1
      if ((tick + k * 5) % 24 === 0 && members.length) {
        const { x, y } = raidSpot((tick + k) % members.length, commanders)
        burst(r, x + 8, y + 4, ['#7affb0', '#ffffff'], 4, { up: 1.2, speed: 0.6 })
      }
      drawHero(g, c, cx, FEET - 16, 'stand', { weapon: r.victory ? 'up' : 'rest' })
      if (selected === c.id) px(g, '#ffd76a', cx + 3, FEET + 1, 10, 1)
      return
    }
    const col = FAMILIAR_COLORS[hash(c.name) % FAMILIAR_COLORS.length]
    const top = FEET - 34 - (k % 2) * 3
    px(g, '#6b4a2a', cx, top, 1, 30)
    const wave = (tick + k * 3) % 8 < 4 ? 0 : 1
    px(g, col, cx + 1, top + wave, 9, 6)
    px(g, '#ffffff', cx + 4, top + 2 + wave, 3, 2)
    drawHero(g, c, cx, FEET - 16, 'stand', { weapon: r.victory ? 'up' : 'rest' })
    if (selected === c.id) px(g, '#ffd76a', cx + 3, FEET + 1, 10, 1)
  })
  // back row first so the front row overlaps it
  const order = members.map((h, i) => [h, i]).sort((a, b) => (a[1] % 2 ? 0 : 1) - (b[1] % 2 ? 0 : 1))
  for (const [h, i] of order) {
    const m = r.members.get(h.id) ?? { dx: 0, hit: 0, t: 0 }
    const { x, y } = raidSpot(i, commanders)
    const cls = classOf(h)
    const phase = m.phase ?? RAID_REST
    const fighting = boss && boss.state === 'fight'
    const swing = r.victory ? 'up' : !fighting ? 'rest' : !cls.ranged ? m.swing ?? 'rest' : phase < 2 ? 'strike' : phase >= RAID_BEAT - 3 ? 'up' : 'rest'
    const running = !boss || boss.state === 'enter' || m.moving
    const pose = r.victory ? (tick % 8 < 4 ? 'cheer' : 'stand') : running ? (tick % 6 < 3 ? 'step' : 'stand') : 'stand'
    const jump = r.victory ? Math.max(0, Math.round(Math.sin((tick + i * 2) / 2) * 3)) : 0
    drawHero(g, h, x + m.dx - (m.hit > 0 ? 2 : 0), y - jump, pose, { weapon: swing, flash: m.hit > 1 ? '#ff8080' : null })
    drawChest(g, h, x + m.dx, y)
    if (selected === h.id) px(g, '#ffd76a', x + 3, y + 17, 10, 1)
    spots.set(h.id, { x, y })
  }
  // handoff ties: a dotted line over the heads of every linked pair
  for (const l of card.links) {
    const a = spots.get(l.from)
    const b = spots.get(l.to)
    if (!a || !b) continue
    const col = l.kind === 'handoff' ? '#6ad0ff' : '#c8a0ff'
    const x1 = a.x + 8
    const x2 = b.x + 8
    const lift = RAID_TOP + 11
    const lo = Math.min(x1, x2)
    const hi = Math.max(x1, x2)
    for (const x of [x1, x2]) {
      px(g, '#120e18', x - 1, lift, 3, a.y - lift - 2)
      px(g, col, x, lift, 1, a.y - lift - 2)
    }
    px(g, '#120e18', lo, lift - 1, hi - lo + 1, 3)
    for (let x = lo; x <= hi; x++) if ((x + Math.floor(tick / 2)) % 3 !== 0) px(g, col, x, lift)
    const mid = Math.round((lo + hi) / 2)
    px(g, '#120e18', mid - 2, lift - 2, 5, 5)
    px(g, col, mid - 1, lift - 1, 3, 3)
    px(g, '#ffffff', mid, lift, 1, 1)
  }
  for (const p of r.proj) {
    if (p.kind === 'slash') {
      const M = p.tier ? WEAPON_GLOW[p.tier - 1] : '#d8dce6'
      px(g, '#ffffff', p.x, p.y - 3, 1, 7)
      px(g, M, p.x - 1, p.y - 4, 1, 2)
      px(g, M, p.x - 1, p.y + 3, 1, 2)
      if (p.tier >= 3) px(g, M, p.x + 1, p.y - 2, 1, 5)
    }
  }
  drawFx(g, { ...r, proj: r.proj.filter((p) => p.kind !== 'slash'), lvlUp: 0 })
  seasonFx(g, 0, RAID_TOP, w, RAID_H, 31)
  if (r.victory > 0) text(g, 'VICTORY', Math.round((r.stand ?? w - 42) / 2) + 6, RAID_TOP + 3, '#ffd040')
  else text(g, `ALLIANCE ${members.length}`, 4, RAID_TOP + 3, '#6ad0ff')
}

/** The inn grows with the guild hall: a fireplace, then a rug and a painting, then a chandelier.
 *  Over the holidays a little tree and a string of lights go up. */
function drawInnDecor(g, w, top, n) {
  const lvl = hallLv('inn')
  const right = w - 30
  if (lvl >= 2) {
    px(g, '#8a2a2a', 28, FEET - 1, Math.max(20, n * BED_W + 4), 2)
    px(g, '#c8a040', 28, FEET - 1, Math.max(20, n * BED_W + 4), 1)
    px(g, '#5a3a1e', 44, top + 5, 12, 9)
    px(g, '#3a6a9a', 45, top + 6, 10, 7)
    px(g, '#5aa04a', 45, top + 10, 10, 3)
    px(g, '#f4f0c8', 51, top + 7, 2, 2)
  }
  if (lvl >= 1) {
    px(g, '#6a6a74', right - 6, FEET - 14, 14, 14)
    px(g, '#4a4a54', right - 7, FEET - 16, 16, 2)
    px(g, '#1e140c', right - 3, FEET - 9, 8, 9)
    const f = tick % 6 < 3
    px(g, '#ff6a2a', right - 2, FEET - 5, 6, 5)
    px(g, '#ffd040', right - 1 + (f ? 0 : 1), FEET - 7, 3, 5)
    g.globalAlpha = 0.1
    px(g, '#ffb040', right - 14, FEET - 22, 30, 22)
    g.globalAlpha = 1
  }
  if (lvl >= 3) {
    const cx = Math.round(w / 2)
    px(g, '#1e140c', cx, top, 1, 5)
    px(g, '#c8a040', cx - 6, top + 5, 13, 1)
    for (const dx of [-6, -2, 2, 6]) {
      px(g, '#f4f0e6', cx + dx, top + 3, 1, 2)
      px(g, (tick + dx) % 6 < 3 ? '#ffd040' : '#ffb030', cx + dx, top + 2, 1, 1)
    }
  }
  if (holiday()) {
    for (let x = 2; x < w; x += 5) {
      const sag = Math.round(Math.sin(x / 8) * 1.5)
      px(g, '#1e140c', x, top + 2 + sag, 5, 1)
      px(g, ['#ff4a4a', '#4aff6a', '#ffd040', '#6ad0ff'][(Math.floor(x / 5) + Math.floor(tick / 4)) % 4], x + 2, top + 3 + sag, 1, 1)
    }
    const tx = 2
    for (let k = 0; k < 6; k++) px(g, '#2a7a3a', tx + 5 - Math.ceil(k / 1.5), FEET - 14 + k * 2, Math.ceil(k / 1.5) * 2 + 1, 2)
    px(g, '#ffd040', tx + 5, FEET - 15, 1, 1)
    px(g, '#5a3a1e', tx + 4, FEET - 2, 2, 2)
    px(g, '#ff4a4a', tx + 3, FEET - 8, 1, 1)
    px(g, '#6ad0ff', tx + 7, FEET - 6, 1, 1)
  }
}

// ---- the inn: sleeping heroes tucked into a row of beds ----------------------------------------
const BED_W = 26
function drawInn(card) {
  const { g, members } = card
  const w = fitWidth(card.canvas, 44 + BED_W * members.length)
  if (card.canvas.width !== w) {
    card.canvas.width = w
    g.imageSmoothingEnabled = false
  }
  g.setTransform(1, 0, 0, 1, 0, -RAID_TOP)
  const top = RAID_TOP
  // timber wall, plank floor
  px(g, '#3e2a1e', 0, top, w, FEET - top)
  for (let y = top + 5; y < FEET; y += 7) px(g, '#2e1e14', 0, y, w, 1)
  for (let x = 9; x < w; x += 23) px(g, '#2e1e14', x, top, 1, FEET - top)
  px(g, '#6a4a2a', 0, FEET, w, RAID_H)
  for (let x = 0; x < w; x += 11) px(g, '#4a321c', x, FEET + 1, 1, RAID_H)
  px(g, '#8a6a3a', 0, FEET, w, 1)
  // a night window with the moon, a lantern and a sign
  px(g, '#1e140c', 4, top + 6, 20, 16)
  px(g, '#1a2450', 5, top + 7, 18, 14)
  px(g, '#f4f0c8', 15, top + 9, 4, 4)
  px(g, '#1a2450', 17, top + 9, 2, 2)
  for (let i = 0; i < 3; i++) if ((tick + i * 7) % 20 < 14) px(g, '#e8eeff', 7 + i * 4, top + 14 + (i % 2) * 3, 1, 1)
  g.save()
  g.beginPath()
  g.rect(5, top + 7, 18, 14)
  g.clip()
  seasonFx(g, 5, top + 7, 18, 14, 77)
  g.restore()
  px(g, '#1e140c', 13, top + 7, 1, 14)
  px(g, '#1e140c', 5, top + 13, 18, 1)
  drawInnDecor(g, w, top, members.length)
  const lx = w - 14
  px(g, '#1e140c', lx + 2, top, 1, 6)
  px(g, '#1e140c', lx, top + 6, 5, 7)
  px(g, tick % 10 < 6 ? '#ffd040' : '#ffb030', lx + 1, top + 7, 3, 5)
  g.globalAlpha = 0.12
  px(g, '#ffd040', lx - 8, top + 2, 21, 20)
  g.globalAlpha = 1
  text(g, 'INN', 30, top + 3, '#ffd76a')
  // the beds
  members.forEach((h, i) => {
    const bx = 30 + i * BED_W
    const cls = classOf(h)
    const pal = heroPal(h)
    px(g, '#5a3a1e', bx, FEET - 16, 3, 16)
    px(g, '#7a5230', bx, FEET - 8, BED_W - 3, 5)
    px(g, '#5a3a1e', bx + BED_W - 5, FEET - 11, 2, 11)
    px(g, '#f4f0e6', bx + 3, FEET - 12, 8, 4)
    // the sleeper's head on the pillow, eyes shut
    const head = art(`head-asleep`, HERO_TOP.slice(0, 7), { ...pal, E: shade(pal.S, -0.45) })
    blit(g, head, bx - 1, FEET - 18)
    if (h.kind === 'bot') blit(g, art('crown', CROWN, CROWN_PAL), bx + 4, FEET - 20)
    // blanket in the class colour, gently rising and falling
    const breathe = (tick + i * 5) % 16 < 8 ? 0 : 1
    px(g, cls.pal.A, bx + 9, FEET - 12 + breathe, BED_W - 14, 5 - breathe)
    px(g, cls.pal.a, bx + 9, FEET - 12 + breathe, BED_W - 14, 1)
    px(g, '#f4f0e6', bx + 9, FEET - 12 + breathe, 2, 5 - breathe)
    if (hallLv('inn') >= 3) for (let k = 0; k < BED_W - 16; k += 3) px(g, '#ffffff', bx + 12 + k, FEET - 10 + breathe + (k % 2), 1, 1)
    if (selected === h.id) px(g, '#ffd76a', bx + 2, FEET + 2, BED_W - 4, 1)
    const z = Math.floor((tick + i * 4) / 5) % 3
    text(g, 'Z', bx + 10 + z * 2, FEET - 22 - z * 4, '#c8d4ff')
  })
}


// ---- the guild hall: a little town that grows as the guild builds -----------------------------
const HALL_W = 200
const HALL_LOOK = {
  forge: { wall: '#7a6a5a', roof: '#5a3a2a', flag: '#ff8a30' },
  training: { wall: '#b89a6a', roof: '#3a6a3a', flag: '#5ad05a' },
  vault: { wall: '#9aa0ac', roof: '#4a5060', flag: '#ffd040' },
  inn: { wall: '#a87850', roof: '#8a3a2a', flag: '#ff6a8a' }
}
function drawRoof(g, color, bx, top, w, snow) {
  const rows = Math.ceil((w + 2) / 2)
  for (let k = 0; k < rows; k++) px(g, color, bx - 1 + k, top - 1 - k, w + 2 - 2 * k, 1)
  if (snow) {
    for (let k = 0; k < rows; k++) {
      px(g, '#ffffff', bx - 1 + k, top - 1 - k, 1, 1)
      px(g, '#ffffff', bx + w - k, top - 1 - k, 1, 1)
    }
    px(g, '#ffffff', bx - 1 + rows - 1, top - rows, Math.max(1, w + 2 - 2 * (rows - 1)), 1)
  }
  return top - rows
}
function drawBuilding(g, key, lvl, x, ground, winter, lights) {
  const look = HALL_LOOK[key]
  if (!lvl) {
    px(g, '#8a6a42', x + 2, ground, 18, 1)
    px(g, '#6b4a2a', x + 10, ground - 8, 1, 8)
    px(g, '#a8803a', x + 6, ground - 11, 9, 4)
    px(g, '#6b4a2a', x + 7, ground - 10, 7, 1)
    return
  }
  const w = 10 + lvl * 4
  const h = 7 + lvl * 3
  const bx = x + Math.round((22 - w) / 2)
  const top = ground - h
  px(g, look.wall, bx, top, w, h)
  px(g, shade(look.wall, -0.25), bx, ground - 1, w, 1)
  const peak = drawRoof(g, look.roof, bx, top, w, winter)
  px(g, '#3a2418', bx + Math.floor(w / 2) - 1, ground - 5, 3, 5)
  const lit = key === 'forge' ? (tick % 6 < 3 ? '#ff8a30' : '#ffb040') : '#ffd76a'
  px(g, lit, bx + 2, top + 2, 2, 2)
  if (lvl >= 2) px(g, lit, bx + w - 4, top + 2, 2, 2)
  if (key === 'forge') {
    px(g, '#5a4a3a', bx + w - 4, top - 6, 3, 6)
    for (let i = 0; i < 3; i++) {
      const k = (tick + i * 6) % 18
      px(g, '#9a94a8', bx + w - 3 + Math.round(Math.sin((tick + i * 5) / 3)), top - 7 - k, 1, 1)
    }
    if (lvl >= 2) px(g, '#3a3a44', bx + w + 1, ground - 3, 4, 2), px(g, '#3a3a44', bx + w + 2, ground - 1, 2, 1)
  } else if (key === 'training') {
    for (let d = 0; d < (lvl >= 3 ? 2 : 1); d++) {
      const dx = bx - 4 - d * 5
      px(g, '#6b4a2a', dx + 1, ground - 9, 1, 9)
      px(g, '#d8c080', dx, ground - 8, 3, 4)
      px(g, '#d83a3a', dx + 1, ground - 7, 1, 1)
    }
  } else if (key === 'vault') {
    px(g, '#ffd040', bx + Math.floor(w / 2) - 1, ground - 5, 3, 5)
    px(g, '#ffd040', bx + Math.floor(w / 2) - 1, top - 3, 3, 3)
    if (lvl >= 3 && tick % 10 < 4) px(g, '#ffffff', bx + Math.floor(w / 2), top - 3, 1, 1)
  } else if (key === 'inn') {
    px(g, '#6b4a2a', bx + w, top + 3, 3, 1)
    px(g, '#a8803a', bx + w + 1, top + 4, 3, 3)
  }
  if (lvl >= 3) {
    px(g, '#3a2418', bx + Math.floor(w / 2), peak - 6, 1, 6)
    const wave = tick % 8 < 4 ? 0 : 1
    px(g, look.flag, bx + Math.floor(w / 2) + 1, peak - 6 + wave, 4, 3)
  }
  if (lights) for (let k = 0; k < w; k += 3) px(g, ['#ff4a4a', '#4aff6a', '#ffd040', '#6ad0ff'][(k / 3 + Math.floor(tick / 4)) % 4], bx + k, top, 1, 1)
}
function drawHall(card) {
  const { g } = card
  const w = fitWidth(card.canvas, HALL_W)
  if (card.canvas.width !== w) {
    card.canvas.width = w
    g.imageSmoothingEnabled = false
  }
  g.setTransform(1, 0, 0, 1, 0, 0)
  const season = seasonOn ? seasonNow() : 'summer'
  const winter = season === 'winter'
  const sky = { winter: '#a8c0dc', spring: '#a8d8f0', summer: '#88c8f0', autumn: '#e8c898' }[season]
  const grass = { winter: '#e8eef8', spring: '#7ac05a', summer: '#5aa83a', autumn: '#b8983a' }[season]
  px(g, sky, 0, 0, w, 54)
  px(g, shade(sky, 0.25), 0, 30, w, 14)
  const ground = 44
  px(g, grass, 0, ground, w, 10)
  px(g, shade(grass, -0.12), 0, ground, w, 1)
  px(g, '#c8a878', 0, ground + 4, w, 3)
  const lights = holiday()
  const cx = Math.round(w / 2)
  // the guild hall itself in the middle, with the guild's level on its banner
  const hx = cx - 17
  px(g, '#c8b890', hx, ground - 22, 34, 22)
  px(g, '#a89870', hx, ground - 1, 34, 1)
  const peak = drawRoof(g, '#4a5a9a', hx, ground - 22, 34, winter)
  px(g, '#3a2418', cx - 3, ground - 9, 6, 9)
  px(g, '#ffd76a', hx + 4, ground - 18, 4, 4)
  px(g, '#ffd76a', hx + 26, ground - 18, 4, 4)
  px(g, '#3a2418', cx, peak - 8, 1, 8)
  px(g, '#6ad0ff', cx + 1, peak - 8 + (tick % 8 < 4 ? 0 : 1), 6, 4)
  px(g, '#b8363a', cx - 6, ground - 20, 12, 9)
  text(g, `${guildLevel()}`, cx - (guildLevel() >= 10 ? 3 : 1), ground - 18, '#ffd040')
  if (lights) for (let k = 0; k < 34; k += 3) px(g, ['#ff4a4a', '#4aff6a', '#ffd040', '#6ad0ff'][(k / 3 + Math.floor(tick / 4)) % 4], hx + k, ground - 22, 1, 1)
  // the four plots
  const plots = [['forge', cx - 70], ['training', cx - 45], ['vault', cx + 22], ['inn', cx + 47]]
  for (const [key, x] of plots) drawBuilding(g, key, hallLv(key), x, ground, winter, lights)
  if (hallBuilt && tick - hallBuilt.at < 30) {
    const x = plots.find((p) => p[0] === hallBuilt.key)[1]
    if ((tick - hallBuilt.at) % 6 < 4) text(g, 'UP!', x + 5, 4, '#ffd040')
    if (tick - hallBuilt.at < 2) burst(card.fx, x + 11, ground - 10, ['#ffd040', '#ffffff', '#6ad0ff'], 16, { up: 1.5 })
  }
  stepParticles(card.fx)
  for (const f of card.fx.fx) px(g, f.color, Math.round(f.x), Math.round(f.y), 1, 1)
  seasonFx(g, 0, 0, w, 54, 5)
}

// ---- DOM: cards, captions, details ------------------------------------------------------------
const guild = document.getElementById('guild')
const statsEl = document.getElementById('stats')
const detail = document.getElementById('detail')
const hideBtn = document.getElementById('hide-resting')
const cards = new Map()
let snapshot = null
let selected = null
let tick = 0

const foeName = (mon, def) => `${mon?.size ? `${t(mon.size === 2 ? 'giant' : 'elite')} ` : ''}${L(def)}`
function captionOf(hero, party, view, sim) {
  switch (view) {
    case 'battle': {
      const mon = MONSTERS[sim.mon?.type ?? monsterFor(hero)]
      const what = hero.toolInput ? base(hero.toolInput) : hero.tool ?? t('planning')
      return t('hunting', foeName(sim.mon, mon), what)
    }
    case 'guard': {
      const busy = party.heroes.filter((h) => h !== hero && ['working', 'waiting', 'blocked', 'monitoring'].includes(h.state)).length
      return hero.kind === 'bot' && busy ? t('watching', busy) : t('guarding')
    }
    case 'wait': return `❓ ${hero.ask ?? t('waiting')}`
    case 'down': return t('down')
    case 'victory': return `🏆 ${hero.said ?? t('questDone')}`
    case 'sleep': return t('sleeping')
    default: return hero.state === 'idle' ? t('dozing') : `🔥 ${hero.said ?? t('resting')}`
  }
}

function makeCard(hero) {
  const el = document.createElement('div')
  el.className = 'card'
  el.innerHTML = '<canvas width="96" height="54"></canvas><div class="meta"><span class="name"></span><span class="cls"></span></div><div class="line"></div><div class="xp"><i></i></div>'
  const canvas = el.querySelector('canvas')
  const g = canvas.getContext('2d')
  g.imageSmoothingEnabled = false
  const card = { el, g, canvas, hero, party: null, nameEl: el.querySelector('.name'), clsEl: el.querySelector('.cls'), lineEl: el.querySelector('.line'), xpEl: el.querySelector('.xp i') }
  el.addEventListener('click', () => select(card.hero.id))
  return card
}

function makeRaidCard(party) {
  const el = document.createElement('div')
  el.className = 'card raid'
  el.innerHTML = '<canvas width="144" height="54"></canvas><div class="meta"><span class="name"></span><span class="cls"></span></div><div class="chips"></div>'
  const canvas = el.querySelector('canvas')
  const g = canvas.getContext('2d')
  g.imageSmoothingEnabled = false
  return { raid: true, el, g, canvas, party, theme: null, partyOf: new Map(), roles: new Map(), links: [], members: [], commanders: [], nameEl: el.querySelector('.name'), clsEl: el.querySelector('.cls'), chipsEl: el.querySelector('.chips') }
}

function refreshRaidCaption(card) {
  const { party, members, commanders } = card
  const r = raidOf(party)
  const boss = MONSTERS[r.boss?.type ?? bossFor(members)]
  const on = [...members, ...commanders].some((h) => h.id === selected)
  card.el.className = `card raid${on ? ' selected' : ''}`
  const bands = new Set(members.map((h) => card.partyOf.get(h.id)))
  for (const c of commanders) bands.add(card.partyOf.get(c.id))
  const support = commanders.filter((c) => card.roles.get(c.id) === 'support').length
  const command = commanders.length - support
  card.nameEl.textContent = t('raidName', bands.size, members.length, command, support)
  card.clsEl.textContent = r.victory ? t('bossDown') : t('raidHunting', foeName(r.boss, boss))
  const people = [...commanders, ...members]
  const html = people
    .map((h) => {
      const st = statOf(h.id)
      const what = card.roles.get(h.id) === 'support' ? t('handoffSupport') : commanders.includes(h) ? t('commanding') : h.toolInput ? base(h.toolInput) : h.tool ?? t('planning')
      return `<button class="chip${selected === h.id ? ' on' : ''}" data-id="${esc(h.id)}" title="${esc(h.name)} · ${esc(what)}">${h.kind === 'bot' ? '♛ ' : ''}${esc(h.name)} <small>${h.kind === 'bot' ? '' : `${esc(card.partyOf.get(h.id) ?? '')} · `}${clsName(h)} ${levelOf(st.xp)}${gearBadge(h.id)} · ${esc(what)}</small></button>`
    })
    .join('')
  if (card.chipsEl.innerHTML !== html) {
    card.chipsEl.innerHTML = html
    for (const b of card.chipsEl.querySelectorAll('.chip')) b.addEventListener('click', () => select(b.dataset.id))
  }
}

function makeHallCard() {
  const el = document.createElement('div')
  el.className = 'card raid hall'
  el.innerHTML = '<canvas width="200" height="54"></canvas><div class="meta"><span class="name"></span><span class="cls"></span></div><details class="manage"><summary></summary><div class="shop builds"></div><div class="book"></div></details>'
  const canvas = el.querySelector('canvas')
  const g = canvas.getContext('2d')
  g.imageSmoothingEnabled = false
  return { hall: true, el, g, canvas, fx: { fx: [], nums: [] }, nameEl: el.querySelector('.name'), clsEl: el.querySelector('.cls'), sumEl: el.querySelector('summary'), buildsEl: el.querySelector('.builds'), bookEl: el.querySelector('.book') }
}

const monIcons = new Map()
/** A monster as a small image for the bestiary; a dark silhouette until someone has slain one. */
function monIcon(type, seen) {
  const key = `${type}|${seen}`
  if (!monIcons.has(key)) {
    const def = MONSTERS[type]
    monIcons.set(key, art(`book-${type}`, def.rows, def.pal, seen ? null : '#3a3346').toDataURL())
  }
  return monIcons.get(key)
}

function refreshHallCaption(card) {
  const gold = treasury()
  card.nameEl.textContent = `${t('hallName', guildLevel())}`
  card.clsEl.textContent = `${t('treasury')} ${gold}G`
  card.sumEl.textContent = t('hallManage')
  const builds = `<h4>${t('buildings')} <small>${t('treasury')} <b>${gold}G</b></small></h4>${BUILDINGS.map((b) => {
    const lvl = hallLv(b.id)
    const max = lvl >= b.cost.length
    const price = b.cost[lvl]
    return `<div class="item"><span class="ic">${b.icon}</span><span class="nm">${L(b)} <small>${lvl}/${b.cost.length}</small></span><span class="fx">${lvl ? b.desc(lvl) : t('none')}${max ? '' : ` → ${b.desc(lvl + 1)}`}</span><button class="buy" data-k="${b.id}" ${max || gold < price ? 'disabled' : ''}>${max ? 'MAX' : `${price}G`}</button></div>`
  }).join('')}`
  if (card.buildsEl.innerHTML !== builds) {
    card.buildsEl.innerHTML = builds
    for (const b of card.buildsEl.querySelectorAll('.buy')) {
      b.addEventListener('click', (e) => {
        e.stopPropagation()
        if (build(b.dataset.k)) {
          if (snapshot) apply(snapshot)
          refreshCaption(card)
        }
      })
    }
  }
  // the guild's bestiary and rare finds, summed over every hero
  const book = {}
  const loot = {}
  for (const st of Object.values(stats)) {
    for (const [k, n] of Object.entries(st.book ?? {})) book[k] = (book[k] ?? 0) + n
    for (const [k, n] of Object.entries(st.loot ?? {})) loot[k] = (loot[k] ?? 0) + n
  }
  const bookHtml = `<h4>${t('bestiary')}</h4><div class="mons">${Object.keys(MONSTERS)
    .map((k) => `<span class="mon${book[k] ? '' : ' unseen'}"><img src="${monIcon(k, !!book[k])}" alt="">${book[k] ? `${esc(L(MONSTERS[k]))} <b>${book[k]}</b>` : '???'}</span>`)
    .join('')}</div><h4>${t('rareFinds')}</h4><div class="mons">${LOOT.map((l) => `<span class="mon${loot[l.id] ? '' : ' unseen'}">${loot[l.id] ? `${l.icon} ${esc(L(l))} <b>×${loot[l.id]}</b>` : '❔ ???'}</span>`).join('')}</div>`
  if (card.bookEl.innerHTML !== bookHtml) card.bookEl.innerHTML = bookHtml
}

function makeInnCard() {
  const el = document.createElement('div')
  el.className = 'card raid inn'
  el.innerHTML = '<canvas width="144" height="54"></canvas><div class="meta"><span class="name"></span><span class="cls"></span></div><div class="chips"></div>'
  const canvas = el.querySelector('canvas')
  const g = canvas.getContext('2d')
  g.imageSmoothingEnabled = false
  return { inn: true, el, g, canvas, members: [], partyOf: new Map(), nameEl: el.querySelector('.name'), clsEl: el.querySelector('.cls'), chipsEl: el.querySelector('.chips') }
}

function refreshInnCaption(card) {
  const on = card.members.some((h) => h.id === selected)
  card.el.className = `card raid inn${on ? ' selected' : ''}`
  card.nameEl.textContent = t('innName')
  card.clsEl.textContent = t('sleeping')
  const html = card.members
    .map((h) => `<button class="chip${selected === h.id ? ' on' : ''}" data-id="${esc(h.id)}" title="${esc(h.name)}">${h.kind === 'bot' ? '♛ ' : ''}${esc(h.name)} <small>${esc(card.partyOf.get(h.id) ?? '')} · ${clsName(h)} ${levelOf(statOf(h.id).xp)}${gearBadge(h.id)}</small></button>`)
    .join('')
  if (card.chipsEl.innerHTML !== html) {
    card.chipsEl.innerHTML = html
    for (const b of card.chipsEl.querySelectorAll('.chip')) b.addEventListener('click', () => select(b.dataset.id))
  }
}

function refreshCaption(card) {
  if (card.hall) return refreshHallCaption(card)
  if (card.inn) return refreshInnCaption(card)
  if (card.raid) return refreshRaidCaption(card)
  const { hero, party } = card
  const sim = simOf(hero)
  const view = viewOf(hero, sim)
  const st = statOf(hero.id)
  const lvl = levelOf(st.xp)
  const cls = classOf(hero)
  card.el.className = `card ${hero.state}${selected === hero.id ? ' selected' : ''}`
  const title = titleOf(hero.id)
  card.nameEl.innerHTML = `${hero.kind === 'bot' ? '<span class="crown">♛</span> ' : ''}${esc(hero.name)}${title ? ` <small class="title">${esc(title)}</small>` : ''}`
  card.nameEl.title = title ? `${hero.name} · ${title}` : hero.name
  card.clsEl.innerHTML = `${hero.kind === 'bot' ? `${t('master')} ` : ''}${promoted(hero) ? '★' : ''}${clsName(hero)} Lv.${lvl}${gearBadge(hero.id)}`
  const line = captionOf(hero, party, view, sim)
  card.lineEl.textContent = line
  card.lineEl.title = line
  card.xpEl.style.width = `${Math.round((100 * (st.xp - xpFor(lvl))) / Math.max(1, xpFor(lvl + 1) - xpFor(lvl)))}%`
}

const RESTING = new Set(['done', 'idle', 'asleep'])

function apply(snap) {
  snapshot = snap
  assignClasses(snap.parties.flatMap((p) => p.heroes))
  const now = Date.now()
  const dt = lastApplyAt ? Math.min(now - lastApplyAt, 15000) : 0
  lastApplyAt = now
  noteActivity(snap.parties.flatMap((p) => p.heroes), now)
  const seen = new Set()
  const frag = document.createDocumentFragment()
  let heroes = 0
  let fighting = 0
  let need = 0
  // everyone at work at once, whichever bot or project they belong to, joins one alliance; a bot
  // that keeps an eye on its own desks in it commands from the back
  const allied = []
  for (const party of snap.parties) for (const h of party.heroes) if (h.state === 'working') allied.push({ h, party })
  const inAlliance = new Set()
  // whoever handed work to (or took it from) a hero at work stands with it as support, unless it
  // needs you itself
  links = rememberLinks(snap.links)
  const byId = new Map()
  for (const party of snap.parties) for (const h of party.heroes) byId.set(h.id, { h, party })
  const fightingIds = new Set(allied.map((a) => a.h.id))
  const supporters = []
  for (const l of links) {
    for (const [mine, other] of [[l.from, l.to], [l.to, l.from]]) {
      const o = byId.get(other)
      if (!fightingIds.has(mine) || !o || fightingIds.has(other) || supporters.some((x) => x.h.id === other)) continue
      if (o.h.state === 'waiting' || o.h.state === 'blocked') continue
      supporters.push(o)
    }
  }
  if (allied.length >= 2 || (allied.length >= 1 && supporters.length >= 1)) {
    const fighting = new Set(allied.map((a) => a.party.id))
    const roles = new Map()
    const commanders = snap.parties.filter((p) => fighting.has(p.id)).map((p) => p.heroes.find((h) => h.kind === 'bot' && h.state === 'monitoring')).filter(Boolean)
    for (const c of commanders) roles.set(c.id, 'command')
    for (const s of supporters) if (!roles.has(s.h.id)) {
      roles.set(s.h.id, 'support')
      commanders.push(s.h)
    }
    let card = cards.get('raid:all')
    if (!card) cards.set('raid:all', (card = makeRaidCard({ id: 'all', name: 'alliance' })))
    const counts = {}
    for (const a of allied) counts[a.party.id] = (counts[a.party.id] ?? 0) + 1
    const lead = snap.parties.find((p) => p.id === Object.entries(counts).sort((x, y) => y[1] - x[1])[0][0])
    card.theme = themeOf(lead)
    card.members = allied.map((a) => a.h)
    card.commanders = commanders
    card.partyOf = new Map([...allied, ...supporters].map((a) => [a.h.id, a.party.name]))
    for (const c of commanders) if (!card.partyOf.has(c.id)) card.partyOf.set(c.id, byId.get(c.id)?.party.name)
    card.roles = roles
    card.links = links
    for (const h of [...card.members, ...commanders]) inAlliance.add(h.id)
    seen.add('raid:all')
    refreshCaption(card)
    const section = document.createElement('section')
    section.innerHTML = `<h2>⚔ ${t('alliance')} <small>${[...new Set([...allied, ...supporters].map((a) => a.party.name))].map(esc).join(' · ')}</small></h2><div class="grid"></div>`
    section.querySelector('.grid').appendChild(card.el)
    frag.appendChild(section)
  } else raids.delete('all')
  for (const party of snap.parties) {
    const visible = party.heroes.filter((h) => !hideResting || !RESTING.has(h.state))
    for (const hero of party.heroes) {
      heroes++
      if (hero.state === 'working') fighting++
      if (hero.state === 'waiting' || hero.state === 'blocked') need++
      const sim = simOf(hero)
      if (hero.state === 'working' && dt) {
        dayOf(hero.id).work += dt
        statsDirty = true
      }
      if (hero.state !== sim.state && sim.seen && (hero.state === 'waiting' || hero.state === 'blocked')) dayOf(hero.id).waits++
      if (hero.state !== sim.state) {
        if (hero.state === 'done' && snapshot && sim.seen) sim.doneAt = Date.now()
        sim.state = hero.state
      }
      sim.seen = true
    }
    if (!visible.length) continue
    const section = document.createElement('section')
    const theme = themeOf(party)
    section.innerHTML = `<h2>${party.bot ? '🏰' : '🗺'} ${esc(party.name)} ${party.bot ? t('expedition') : t('party')} <small>${L(theme)} · ${t('members', party.heroes.length)}</small></h2><div class="grid"></div>`
    const grid = section.querySelector('.grid')
    const solo = visible.filter((h) => !inAlliance.has(h.id) && h.state !== 'asleep')
    if (!solo.length) continue
    for (const hero of solo) {
      seen.add(hero.id)
      let card = cards.get(hero.id)
      if (!card) cards.set(hero.id, (card = makeCard(hero)))
      card.hero = hero
      card.party = party
      refreshCaption(card)
      grid.appendChild(card.el)
    }
    frag.appendChild(section)
  }
  // the guild hall: the town everyone's gold builds
  if (snap.parties.length) {
    let card = cards.get('hall')
    if (!card) cards.set('hall', (card = makeHallCard()))
    seen.add('hall')
    refreshCaption(card)
    const section = document.createElement('section')
    section.innerHTML = `<h2>🏛 ${t('hall')} <small>${t('hallSub', guildLevel(), treasury())}</small></h2><div class="grid"></div>`
    section.querySelector('.grid').appendChild(card.el)
    frag.appendChild(section)
  }
  // whoever is asleep checks into the inn at the bottom
  const sleepers = hideResting ? [] : snap.parties.flatMap((p) => p.heroes.filter((h) => h.state === 'asleep').map((h) => ({ h, party: p })))
  if (sleepers.length) {
    let card = cards.get('inn')
    if (!card) cards.set('inn', (card = makeInnCard()))
    card.members = sleepers.map((a) => a.h)
    card.partyOf = new Map(sleepers.map((a) => [a.h.id, a.party.name]))
    seen.add('inn')
    refreshCaption(card)
    const section = document.createElement('section')
    section.innerHTML = `<h2>🛏 ${t('inn')} <small>${t('innGuests', sleepers.length)}</small></h2><div class="grid"></div>`
    section.querySelector('.grid').appendChild(card.el)
    frag.appendChild(section)
  }
  for (const [id] of cards) if (!seen.has(id)) cards.delete(id)
  guild.replaceChildren(frag)
  if (!snap.parties.length) guild.innerHTML = `<div class="empty">${snap.error ? t('lostContact', esc(snap.error)) : t('noHeroes')}</div>`
  const total = Object.values(stats).reduce((a, s) => ({ kills: a.kills + s.kills, gold: a.gold + s.gold }), { kills: 0, gold: 0 })
  statsEl.innerHTML = t('stats', snap.parties.length, heroes, fighting, need, total.kills, total.gold)
  renderDetail()
}

function select(id) {
  selected = selected === id ? null : id
  for (const c of cards.values()) refreshCaption(c)
  renderDetail()
}

function findHero(id) {
  for (const p of snapshot?.parties ?? []) for (const h of p.heroes) if (h.id === id) return { hero: h, party: p }
  return null
}


function renderDetail() {
  const found = selected && findHero(selected)
  if (!found) {
    detail.className = ''
    detail.innerHTML = ''
    return
  }
  const { hero, party } = found
  const st = statOf(hero.id)
  const cls = classOf(hero)
  const rows = [
    [t('rowClass'), `${hero.kind === 'bot' ? `${t('master')} · ` : ''}${clsName(hero)} Lv.${levelOf(st.xp)} (XP ${st.xp})${promoted(hero) ? '' : ` · ${t('promoAt', L(PROMOS[cls.id]), PROMO_LV)}`}`],
    titleOf(hero.id) && [t('rowTitle'), titleOf(hero.id)],
    [t('rowToday'), t('today', fmtDur(dayOf(hero.id).work), dayOf(hero.id).kills, dayOf(hero.id).waits, dayOf(hero.id).lines ?? 0, dayOf(hero.id).commits ?? 0)],
    [t('rowParty'), `${party.name} ${party.bot ? t('expedition') : t('party')}`],
    hero.where && [t('rowWhere'), hero.where],
    [t('rowState'), t('states')[hero.state] ?? hero.state],
    hero.task && [t('rowQuest'), hero.task],
    hero.tool && [t('rowSkill'), `${hero.tool}${hero.toolInput ? ` · ${hero.toolInput}` : ''}`],
    hero.ask && [t('rowAsk'), hero.ask],
    hero.said && [t('rowSaid'), hero.said],
    (() => {
      const tied = links.filter((l) => l.from === hero.id || l.to === hero.id)
      if (!tied.length) return null
      const name = (id) => findHero(id)?.hero.name ?? id.replace(/^bot:/, '')
      return [t('rowAllies'), tied.map((l) => (l.from === hero.id ? `→ ${name(l.to)}` : `← ${name(l.from)}`) + ` (${l.kind === 'handoff' ? t('handoff') : t('message')})`).join(', ')]
    })(),
    hero.familiars?.length && [t('rowFamiliars'), hero.familiars.map((f) => f.role ?? 'agent').join(', ')],
    [t('rowRecord'), t('record', st.kills, st.gold)],
    Object.keys(st.book ?? {}).length && [t('rowBook'), Object.entries(st.book).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${L(MONSTERS[k])} ${n}`).join(' · ')],
    Object.keys(st.loot ?? {}).length && [t('rowLoot'), LOOT.filter((l) => st.loot[l.id]).map((l) => `${l.icon} ${L(l)} ×${st.loot[l.id]}`).join(' · ')]
  ].filter(Boolean)
  detail.className = 'open'
  detail.innerHTML = `<h3><span>${hero.kind === 'bot' ? '♛ ' : ''}${esc(hero.name)}</span><button title="${t('close')}">✕</button></h3><dl>${rows
    .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`)
    .join('')}</dl><div class="shop"><h4>${t('shop')} <small>${t('owned')} <b>${st.gold}G</b></small></h4>${GEAR.map((item) => {
    const lvl = gearLv(hero.id, item.id)
    const max = lvl >= item.max
    const price = priceOf(item, lvl)
    return `<div class="item"><span class="ic">${item.icon}</span><span class="nm">${L(item)} <small>${lvl}/${item.max}</small></span><span class="fx">${lvl ? item.desc(lvl) : t('none')}${max ? '' : ` → ${item.desc(lvl + 1)}`}</span><button class="buy" data-k="${item.id}" ${max || st.gold < price ? 'disabled' : ''}>${max ? 'MAX' : `${price}G`}</button></div>`
  }).join('')}</div><button class="open-btn" ${hero.paneKey ? '' : 'disabled'}>${t('openInOrca')}</button><span class="note"></span>`
  for (const b of detail.querySelectorAll('.buy')) {
    b.addEventListener('click', (e) => {
      e.stopPropagation()
      if (buy(hero.id, b.dataset.k)) {
        if (snapshot) apply(snapshot)
        else renderDetail()
      }
    })
  }
  detail.querySelector('h3 button').addEventListener('click', () => select(hero.id))
  const btn = detail.querySelector('.open-btn')
  const note = detail.querySelector('.note')
  if (!hero.paneKey) note.textContent = t('botOpenNote')
  btn.addEventListener('click', async () => {
    btn.disabled = true
    note.textContent = t('moving')
    try {
      const out = await orca.plugin.request('guild.switch', { paneKey: hero.paneKey }, { timeoutMs: 20000 })
      // the worker answers with a code for the cases it knows
      note.textContent = out.ok ? '' : T[lang][out.error] && typeof T[lang][out.error] === 'string' ? t(out.error) : out.error
    } catch (error) {
      note.textContent = error?.message ?? String(error)
    }
    btn.disabled = false
  })
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && selected) select(selected)
})

function renderHide() {
  hideBtn.setAttribute('aria-pressed', String(hideResting))
  hideBtn.textContent = t('hideResting')
  hideBtn.title = t('hideRestingTitle')
}

const langBtn = document.getElementById('lang')
function renderLang() {
  document.documentElement.lang = lang
  langBtn.textContent = t('langButton')
  langBtn.title = t('langTitle')
  if (!snapshot) statsEl.textContent = t('opening')
}
langBtn.addEventListener('click', () => {
  lang = lang === 'ko' ? 'en' : 'ko'
  try {
    localStorage.setItem(LANG_KEY, lang)
  } catch {}
  renderLang()
  renderHide()
  renderSeason()
  if (snapshot) apply(snapshot)
  for (const c of cards.values()) refreshCaption(c)
})
renderLang()
hideBtn.addEventListener('click', () => {
  hideResting = !hideResting
  try {
    localStorage.setItem(HIDE_KEY, String(hideResting))
  } catch {}
  renderHide()
  if (snapshot) apply(snapshot)
})
renderHide()
const seasonBtn = document.getElementById('season')
function renderSeason() {
  seasonBtn.setAttribute('aria-pressed', String(seasonOn))
  seasonBtn.textContent = t('seasons')[seasonNow()]
  seasonBtn.title = t('seasonTitle')
}
seasonBtn.addEventListener('click', () => {
  seasonOn = !seasonOn
  try {
    localStorage.setItem(SEASON_KEY, String(seasonOn))
  } catch {}
  renderSeason()
})
renderSeason()

// ---- loops ------------------------------------------------------------------------------------
async function poll() {
  if (document.visibilityState !== 'hidden') {
    try {
      apply(await orca.plugin.request('guild.snapshot', undefined, { timeoutMs: 15000 }))
    } catch (error) {
      if (!snapshot) statsEl.textContent = t('workerDown', error?.message ?? error)
    }
  }
  setTimeout(poll, POLL_MS)
}

setInterval(() => {
  if (document.visibilityState === 'hidden') return
  tick++
  for (const card of cards.values()) {
    if (!card.el.isConnected) continue
    if (card.hall) drawHall(card)
    else if (card.inn) drawInn(card)
    else if (card.raid) drawRaid(card)
    else drawScene(card)
    if (tick % FPS === 0) refreshCaption(card)
  }
}, 1000 / FPS)

/** For screenshots and demos without Orca: `?demo` in the URL fills the guild with made-up heroes. */
const DEMO_CALLS = [
  ['Edit', 'src/panel.js'], ['Edit', 'src/login.ts'], ['Write', 'src/session.ts'], ['Edit', 'README.md'], ['Edit', 'package.json'],
  ['Bash', 'npm test'], ['Bash', 'npm run build'], ['Bash', 'git status'], ['Bash', 'node seed.js'],
  ['Read', 'src/worker.ts'], ['Grep', 'onLogin'], ['WebFetch', 'https://example.com/docs'], ['mcp__linear__get_issue', 'WEB-160'], ['Agent', 'review the change']
]
/** Plays three seconds of made-up work: tool calls, lines written, now and then a commit. */
function demoTurn(snap) {
  for (const p of snap.parties) for (const h of p.heroes) {
    if (h.state !== 'working' || Math.random() < 0.25) continue
    ;[h.tool, h.toolInput] = DEMO_CALLS[rand(0, DEMO_CALLS.length - 1)]
    h.call = `${h.name}${Math.random()}`
    const work = { ...h.work }
    if (/Edit|Write/.test(h.tool)) {
      const lines = rand(3, 90)
      work.open += lines
      work.lines += lines
    } else if (h.toolInput === 'git status' && work.open > 60) {
      work.open = 0
      work.commits++
      work.commit = `c${work.commits}`
    }
    h.work = work
  }
  return snap
}
function demo() {
  const h = (name, state, tool = null, extra = {}) => ({
    id: `demo:${name}`, kind: 'agent', name, where: 'feature/demo', state, tool, toolInput: tool ? 'src/panel.js' : null,
    call: tool && `${name}0`, path: tool && `/demo/${name}`, work: tool ? { open: { 'API-42': 180, 'Search fix': 40 }[name] ?? 0, lines: 200, commits: 0, commit: null } : null,
    task: 'Fix the login bug', said: 'Done: the login bug is fixed.', ask: null, familiars: [], paneKey: null, environment: null, ...extra
  })
  return {
    at: Date.now(), error: null,
    links: [{ from: 'demo:Log bro', to: 'demo:WEB-160', kind: 'handoff' }],
    parties: [
      { id: 'bot:Dev bro', name: 'Dev bro', bot: true, heroes: [
        { ...h('Dev bro', 'monitoring'), kind: 'bot', id: 'demo:bot' },
        h('WEB-160', 'working', 'Edit', { familiars: [{ id: 'a', role: 'Explore' }, { id: 'b', role: 'Plan' }] }),
        h('API-42', 'working', 'Bash'),
        h('DOC-7', 'waiting', null, { ask: t('demoAsk') })
      ] },
      { id: 'bot:Log bro', name: 'Log bro', bot: true, heroes: [{ ...h('Log bro', 'done'), kind: 'bot', id: 'demo:Log bro' }] },
      { id: 'repo:website', name: 'website', bot: false, heroes: [
        h('Search fix', 'working', 'Grep'), h('Hotfix', 'blocked'), h('Release notes', 'working', 'WebFetch'), h('Done task', 'done'), h('Old branch', 'idle'), h('Night build', 'asleep'), h('Spike', 'asleep')
      ] }
    ]
  }
}

if (new URLSearchParams(location.search).has('demo') || typeof orca === 'undefined') {
  const snap = demo()
  for (const p of snap.parties) for (const h of p.heroes) if (statOf(h.id).gold < 40) statOf(h.id).gold = 120
  apply(snap)
  // mark one as just finished so its victory shows
  const s = sims.get('demo:Done task')
  if (s) s.doneAt = Date.now()
  setInterval(() => apply(demoTurn(snap)), POLL_MS)
} else {
  poll()
}
