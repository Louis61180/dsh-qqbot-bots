// init-daily.js — 生成当天候选文件 fintech-daily-YYYY-MM-DD.json
// 候选池默认 6 条；每批默认发 3 条，主理人发「再推送 N 条」可扩批。
// 用法：node init-daily.js [--max 6] [--batch 3]
const path = require('path');
const fs = require('fs');
const L = require('./lib');

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const argVal = (name, def) => {
  const i = args.indexOf(name);
  return i > -1 ? parseInt(args[i + 1], 10) : def;
};
const MAX = argVal('--max', 3);
const BATCH = argVal('--batch', 3);

(async () => {
  const date = L.todayCst();
  const file = path.join(ROOT, `fintech-daily-${date}.json`);

  // 当天已有候选就不再重建（否则会重置 cursor/sent，把进度冲掉）；要重来显式加 --force
  if (fs.existsSync(file) && !args.includes('--force')) {
    const d = L.readJson(file);
    console.log(`[已存在] 当天候选 ${d.total} 条 | 已发 ${d.sent.length} 条 | cursor=${d.cursor} | pending=${d.pending} | 名词${d.terms_sent ? '已发' : '未发'}。不覆盖，需重来加 --force。`);
    return;
  }

  const db = L.readJson(path.join(__dirname, 'items.json'));
  const content = L.readJson(path.join(__dirname, 'content.json'));

  // 固定顺序：1 金融、1 科技、1 金融+科技；某类缺就少推，不凑数
  const picks = [];
  const missing = [];
  for (const cat of L.CATS) {
    const c = content.items.find((x) => (x.category || '金融') === cat);
    if (c) picks.push(c); else missing.push(cat);
  }
  if (!picks.length) { console.error('content.json 没有可发条目，按规范应停发'); process.exit(1); }
  if (missing.length) console.error(`!! 缺分类：${missing.join('、')}，按规范少推（不凑数）`);

  const limited = picks.slice(0, MAX);
  const batchEnd = Math.min(BATCH, limited.length);

  const items = [];
  for (let i = 0; i < limited.length; i++) {
    const c = limited[i];
    const it = db.items.find((x) => x.source_id === c.source_id && x.title.includes(c.match));
    if (!it) { console.error(`未在 items.json 找到: ${c.source_id} / ${c.match}`); process.exit(1); }
    const chk = await L.checkUrl(it.link);
    items.push({
      idx: i + 1,
      category: (c.category || '金融').trim(),
      source_id: it.source_id,
      source_name: it.source_name,
      source_type: it.source_type,
      lang: it.lang,
      title: it.title,
      link: it.link,
      published_iso: it.published,
      published_rendered: L.fmtDate(it),
      batch: i + 1 <= batchEnd ? 1 : 2,
      url_status: chk.status,
      url_ok: chk.ok,
      card: L.renderCard(i + 1, limited.length, it, c, date),
      comment: L.renderComment(c),
      prompt: L.renderPrompt(i + 1, limited.length, batchEnd),
    });
    console.log(`[${L.pad(i + 1)}] ${chk.ok ? 'URL 200' : 'URL FAIL(' + chk.status + ')'}  ${items[i].category.padEnd(6)} ${it.title.slice(0, 52)}`);
  }

  const bad = items.filter((x) => !x.url_ok);
  if (bad.length) {
    console.error('\n!! 有链接校验失败，拒绝生成当日候选：');
    bad.forEach((b) => console.error('   ' + b.link + ' -> ' + b.url_status));
    process.exit(1);
  }

  const out = {
    date, created_at: new Date().toISOString(),
    total: items.length,
    batch_size: BATCH,
    batch_end: batchEnd,   // 当前这一批发到第几条（含）
    cursor: 1,             // 下一条待发的 idx
    pending: null,
    sent: [],
    terms: [],             // 当天 5 个名词（由 terms.js 写入）
    terms_sent: false,
    terms_at: null,
    items,
  };
  L.writeJson(file, out);
  console.log(`\n已写入 ${file}  | 候选 ${items.length} 条 | 本批 1~${batchEnd} | cursor=1`);
})();
