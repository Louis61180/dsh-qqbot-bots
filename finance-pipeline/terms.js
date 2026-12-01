// terms.js — 每日 5 个名词（2 金融 + 2 科技 + 1 金融+科技）
// 用法：
//   node terms.js            选词（当天固定）并输出可直接发送的名词消息，同时写 terms_sent=true
//   node terms.js --resend   已发过时强制重出同一条消息（不重选、不改时间）
//   node terms.js --dry-run  只预览（不写任何状态），用于验收
//   node terms.js --status   查看今天的名词状态
const path = require('path');
const fs = require('fs');
const L = require('./lib');

const ROOT = path.join(__dirname, '..');
const TERMS_FILE = path.join(__dirname, 'terms.json');
const USED_FILE = path.join(__dirname, 'terms-used.json');
const KEEP_DAYS = 30;

const args = process.argv.slice(2);
const has = (f) => args.includes(f);

// 展示用分类标签：池内写「混合」，消息里写「金融+科技」
const LABEL = { 金融: '金融', 科技: '科技', 混合: '金融+科技' };

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function seedFrom(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function shuffle(arr, rnd) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function loadUsed() {
  if (!fs.existsSync(USED_FILE)) return { version: 1, updated: null, days: {} };
  try { const j = L.readJson(USED_FILE); return { version: 1, updated: null, days: {}, ...j }; }
  catch { return { version: 1, updated: null, days: {} }; }
}
function cutoffYmd(days) {
  const d = new Date(Date.now() - days * 86400000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: L.TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
function usedInWindow(used, dateStr) {
  const cut = cutoffYmd(KEEP_DAYS);
  const set = new Set();
  for (const [d, list] of Object.entries(used.days || {})) {
    if (d === dateStr) continue;          // 当天重选时，允许复用当天自己挑过的（避免重选后撞车）
    if (d >= cut) for (const t of list) set.add(t);
  }
  return set;
}

function pick5(dateStr, exclude) {
  const db = L.readJson(TERMS_FILE);
  const pool = (db.terms || []).filter((t) => t && t.term && t.explain);
  const rnd = mulberry32(seedFrom('northstar-terms-' + dateStr));
  const take = (cat, n) => {
    const avail = shuffle(pool.filter((t) => t.category === cat && !exclude.has(t.term)), rnd);
    return avail.slice(0, n);
  };
  const picked = [...take('金融', 2), ...take('科技', 2), ...take('混合', 1)];
  // 池子不够时（理论上不会）如实报缺，不拿别的类别凑
  return picked.map((t) => ({ term: t.term, category: t.category, label: LABEL[t.category] || t.category, explain: t.explain }));
}

function renderMsg(dateStr, picks) {
  const lines = [`NORTHSTAR TERMS · ${dateStr} · 今日 5 个名词`];
  picks.forEach((t, i) => {
    lines.push(`[${L.pad(i + 1)}] ${t.term}（${t.label || LABEL[t.category] || t.category}）`);
    lines.push(`解释：${t.explain}`);
  });
  lines.push('回复「继续」收今天的 3 条消息。');
  return lines.join('\n');
}

(async () => {
  const date = L.todayCst();
  const file = path.join(ROOT, `fintech-daily-${date}.json`);
  if (!fs.existsSync(file)) {
    console.error(`没有当天候选（${path.basename(file)}）。先运行 node pipeline/init-daily.js --max 3`);
    process.exit(1);
  }
  const d = L.readJson(file);

  if (has('--status')) {
    console.log(`日期 ${date} | 名词 ${d.terms && d.terms.length ? d.terms.map((t) => t.term).join('、') : '未选'} | terms_sent=${!!d.terms_sent} | terms_at=${d.terms_at || '-'}`);
    if (d.terms && d.terms.length) d.terms.forEach((t, i) => console.log(`  [${L.pad(i + 1)}] ${t.term}（${t.label || LABEL[t.category] || t.category}）`));
    return;
  }

  const already = !!(d.terms_sent && d.terms && d.terms.length === 5);
  if (already && !has('--resend') && !has('--dry-run')) {
    console.log(`[已发过] 今日 5 个名词已于 ${d.terms_at || '-'} 发出，不重发。直接回「继续」收第 1 条。`);
    return;
  }

  let picks = (d.terms && d.terms.length === 5) ? d.terms : null;
  if (!picks) picks = pick5(date, usedInWindow(loadUsed(), date));

  if (picks.length !== 5 || !picks.some((p) => p.category === '混合')) {
    console.error('!! 名词池不足 2+2+1（金融/科技/混合），按规范停发；检查 pipeline/terms.json');
    process.exit(1);
  }

  const msg = renderMsg(date, picks);
  console.log(msg);

  if (has('--dry-run')) { console.log('\n（dry-run：未写状态）'); return; }

  // 写回当天状态 + 30 天使用表
  d.terms = picks;
  d.terms_sent = true;
  d.terms_at = new Date().toISOString();
  L.writeJson(file, d);

  const used = loadUsed();
  used.days = used.days || {};
  used.days[date] = picks.map((t) => t.term);
  const cut = cutoffYmd(KEEP_DAYS);
  for (const k of Object.keys(used.days)) if (k < cut) delete used.days[k];
  used.updated = new Date().toISOString();
  L.writeJson(USED_FILE, used);
  console.log(`\n(terms_sent=true，已记入 ${path.basename(USED_FILE)}；发送后等用户回「继续」)`)
})();
