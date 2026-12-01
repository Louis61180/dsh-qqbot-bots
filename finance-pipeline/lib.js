// 共享渲染库：卡片 / 点评 / 提示 全部由模板生成，字段只从 items.json 读
const path = require('path');
const fs = require('fs');

const TZ = 'Asia/Shanghai';
const pad = (n) => String(n).padStart(2, '0');

function partsOf(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) throw new Error('bad date: ' + iso);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d).reduce((a, p) => (a[p.type] = p.value, a), {});
}

// 有时间的：YYYY-MM-DD HH:mm；只有日期的：YYYY-MM-DD（仅日期）
function fmtDate(item) {
  const p = partsOf(item.published);
  const ymd = `${p.year}-${p.month}-${p.day}`;
  return item.hasTime ? `${ymd} ${p.hour}:${p.minute}` : `${ymd}（仅日期）`;
}

function todayCst() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

const LANG = { zh: '中文', en: '英文' };
const CATS = ['金融', '科技', '金融+科技'];

function renderCard(idx, total, item, entry, dateStr) {
  const view = (entry.view || '').trim();
  const fact = (entry.fact || '').trim();
  const cat = (entry.category || '金融').trim();
  return [
    `NORTHSTAR FIN · [${pad(idx)}/${pad(total)}] · ${cat} · ${dateStr}`,
    item.title,
    `来源：${item.source_name}（${LANG[item.lang] || item.lang}）· 发布：${fmtDate(item)}`,
    `摘要：【事实】${fact}${view ? `【观点】${view}` : ''}`,
    `▸ 名词：${(entry.gloss || '').trim()}`,
    `原文：${item.link}`,
  ].join('\n');
}

function renderComment(entry) {
  return [
    '▸ 点评',
    `为什么值得读：${(entry.why || '').trim()}`,
    `和金融科技主线的关系：${(entry.fintech || '').trim()}`,
    `值得思考的问题：${(entry.question || '').trim()}`,
  ].join('\n');
}

// 按批次给提示：本批发完 / 全部发完 / 继续
function renderPrompt(idx, total, batchEnd) {
  if (idx >= total) return `今天 ${total} 条已发完。`;
  if (idx >= batchEnd) return `本批 ${batchEnd} 条已发完，回复「再推送 N 条」继续（今天共 ${total} 条备选）。`;
  return '回复「继续」收下一条。';
}

// 每日 5 个名词：一条消息（2 金融 + 2 科技 + 1 混合），每条带解释
function renderTerms(dateStr, picks) {
  const lines = [`NORTHSTAR TERMS · ${dateStr} · 今日 5 个名词`];
  picks.forEach((t, i) => {
    lines.push(`[${pad(i + 1)}] ${t.term}（${t.category}）`);
    lines.push(`解释：${String(t.explain || '').trim()}`);
  });
  lines.push('回复「继续」收今天的 3 条消息。');
  return lines.join('\n');
}

async function checkUrl(url) {
  try {
    const r = await fetch(url, {
      headers: { 'user-agent': 'NorthstarFin/1.0', accept: 'text/html,*/*' },
      redirect: 'follow',
      signal: AbortSignal.timeout(30000),
    });
    await r.arrayBuffer();
    return { ok: r.status === 200 && r.url === url, status: r.status, finalUrl: r.url };
  } catch (e) {
    return { ok: false, status: 'ERR', finalUrl: null, error: e.name + ': ' + e.message };
  }
}

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const writeJson = (p, o) => fs.writeFileSync(p, JSON.stringify(o, null, 2), 'utf8');

module.exports = { TZ, pad, fmtDate, todayCst, renderCard, renderComment, renderPrompt, renderTerms, checkUrl, readJson, writeJson, CATS };
