// extra.js — 在当天已生成的速览之后追加「额外找」的新条目
// 只追加 items、扩展 total/batch_end；不改 sent / cursor / pending / 名词状态。
// 用法：node pipeline/extra.js [--max 3]
// 前置：pipeline/extra-content.json 由 LLM 写好，格式同 content.json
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
const date = L.todayCst();
const dailyPath = path.join(ROOT, `fintech-daily-${date}.json`);

(async () => {
  if (!fs.existsSync(dailyPath)) {
    console.log('今天还没有生成速览。先发「今日金融速览」生成当天内容。');
    process.exit(2);
  }
  const extraPath = path.join(__dirname, 'extra-content.json');
  if (!fs.existsSync(extraPath)) {
    console.log('没有 pipeline/extra-content.json：先按规则把额外条目内容写进去（格式照 pipeline/content.json）。');
    process.exit(3);
  }

  const d = L.readJson(dailyPath);
  const ex = L.readJson(extraPath);
  const db = L.readJson(path.join(__dirname, 'items.json'));

  const usedLinks = new Set(d.items.map((x) => x.link));
  const picks = [];
  for (const cat of L.CATS) {
    const c = (ex.items || []).find((x) => (x.category || '金融') === cat);
    if (c) picks.push(c);
  }
  if (!picks.length) {
    console.error('extra-content.json 没有可追加条目（按金融/科技/金融+科技分类）。');
    process.exit(1);
  }

  const limited = picks.slice(0, MAX);
  const newTotal = d.items.length + limited.length;
  const appended = [];

  for (let i = 0; i < limited.length; i++) {
    const c = limited[i];
    const it = db.items.find((x) => x.source_id === c.source_id && x.title.includes(c.match));
    if (!it) {
      console.error(`未在 items.json 找到: ${c.source_id} / ${c.match}`);
      process.exit(1);
    }
    if (usedLinks.has(it.link)) {
      console.error(`重复条目（今天已用过）: ${it.title}`);
      process.exit(1);
    }
    const chk = await L.checkUrl(it.link);
    if (!chk.ok) {
      console.error(`!! 额外条目链接校验失败（${chk.status}）：${it.link}`);
      process.exit(1);
    }
    const idx = d.items.length + appended.length + 1;
    const item = {
      idx,
      category: (c.category || '金融').trim(),
      source_id: it.source_id,
      source_name: it.source_name,
      source_type: it.source_type,
      lang: it.lang,
      title: it.title,
      link: it.link,
      published_iso: it.published,
      published_rendered: L.fmtDate(it),
      batch: 2,
      url_status: chk.status,
      url_ok: chk.ok,
      card: L.renderCard(idx, newTotal, it, c, date),
      comment: L.renderComment(c),
      prompt: L.renderPrompt(idx, newTotal, newTotal),
    };
    appended.push(item);
    usedLinks.add(it.link);
    console.log(`[${L.pad(idx)}/${L.pad(newTotal)}] ${item.category} ${it.title.slice(0, 50)}`);
  }

  d.items.push(...appended);
  d.total = newTotal;
  d.batch_end = newTotal;
  L.writeJson(dailyPath, d);
  console.log(`\n已追加 ${appended.length} 条 | 现在共 ${newTotal} 条 | cursor=${d.cursor}（未改动 sent/cursor）`);
  console.log('下一步：node pipeline/next.js 取第 ' + d.cursor + ' 条发送。');
})();
