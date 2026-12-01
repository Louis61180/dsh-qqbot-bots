// next.js — 按发送指针取下一条，输出「卡片 / 点评 / 提示」三条消息原文，并做 URL 200 校验
// 用法：
//   node next.js               预览并锁定 pending（不动 cursor）
//   node next.js --commit      确认已发送，cursor +1
//   node next.js --rollback    撤销 pending
//   node next.js --extend 3    扩批：本批再放 3 条（对应主理人「再推送 3 条」）
//   node next.js --status      查看进度
const path = require('path');
const fs = require('fs');
const L = require('./lib');

const ROOT = path.join(__dirname, '..');
const today = L.todayCst();
const file = path.join(ROOT, `fintech-daily-${today}.json`);
const args = process.argv.slice(2);
const argVal = (name, def) => { const i = args.indexOf(name); return i > -1 ? parseInt(args[i + 1], 10) : def; };

(async () => {
  if (!fs.existsSync(file)) {
    console.log('没有当日候选。请先发「今日金融速览」，我会重新抓取并生成当天候选。');
    process.exit(2);
  }
  const d = L.readJson(file);

  if (args.includes('--status')) {
    console.log(`日期 ${d.date} | 候选 ${d.total} 条 | 本批 1~${d.batch_end} | 已发 ${d.sent.length} 条 | cursor=${d.cursor} | pending=${d.pending} | 名词${d.terms_sent ? '已发' : '未发'}${d.terms && d.terms.length ? '（' + d.terms.map((t) => t.term).join('、') + '）' : ''}`);
    d.sent.forEach((s) => console.log(`  ✓ [${String(s.idx).padStart(2, '0')}] ${s.at}`));
    if (d.cursor <= d.total) console.log(`  ▸ 下一条: [${String(d.cursor).padStart(2, '0')}] ${d.items[d.cursor - 1].category || ''} ${d.items[d.cursor - 1].title}`);
    else console.log('  ▸ 全部发完');
    return;
  }

  // 名词还没发就取条目，等于跳过今天的开头；拦下来
  if (!d.terms_sent) {
    console.log('今天的 5 个名词还没发：先运行 node pipeline/terms.js，把名词消息发出去再来取条目。');
    process.exit(5);
  }

  if (args.includes('--extend')) {
    const n = argVal('--extend', 3);
    if (d.pending) { console.log('有 pending 未确认，先 --commit 或 --rollback'); process.exit(3); }
    if (d.cursor > d.total) { console.log(`今天 ${d.total} 条已发完，没有更多备选。`); return; }
    d.batch_end = Math.min(d.total, Math.max(d.batch_end, d.cursor - 1) + n);
    L.writeJson(file, d);
    console.log(`已扩批：本批发到第 ${d.batch_end} 条（共 ${d.total} 条备选）。`);
    return;
  }

  if (args.includes('--rollback')) {
    d.pending = null; L.writeJson(file, d);
    console.log('pending 已清空，cursor 保持 ' + d.cursor); return;
  }

  if (args.includes('--commit')) {
    if (!d.pending) { console.log('没有待确认的条目（pending 为空），跳过 commit'); return; }
    const idx = d.pending;
    d.sent.push({ idx, at: new Date().toISOString() });
    d.cursor = idx + 1;
    d.pending = null;
    L.writeJson(file, d);
    console.log(`已确认发送 [${String(idx).padStart(2, '0')}]，下一条 cursor=${d.cursor}` + (d.cursor > d.total ? '（已全部发完）' : ''));
    return;
  }

  // ---- 正常取下一轮 ----
  if (d.pending) { console.log(`上一条 [${String(d.pending).padStart(2, '0')}] 已渲染但未确认。先 --commit 或 --rollback。`); process.exit(3); }
  if (d.cursor > d.total) { console.log(`今天 ${d.total} 条已发完。`); return; }

  const item = d.items[d.cursor - 1];
  if (item.idx > d.batch_end) {
    console.log(`本批 3 条已发完，还有 ${d.total - d.sent.length} 条备选。主理人发「再推送 N 条」后执行：node next.js --extend N`);
    process.exit(4);
  }

  const chk = await L.checkUrl(item.link);
  if (!chk.ok) {
    console.log(`!! 第 ${item.idx} 条链接校验失败（${chk.status}），已阻止发送：`);
    console.log('   ' + item.link);
    process.exit(1);
  }

  // 提示随批次动态重算，保证「本批发完」这类文案不会写死在文件里
  const prompt = L.renderPrompt(item.idx, d.total, d.batch_end);
  const messages = [item.card, item.comment, prompt];
  if (messages.length > 3) { console.log('!! 单轮消息超过 3 条，已阻止'); process.exit(1); }

  console.log(`=== ROUND ${item.idx}/${d.total} (本批发到 ${d.batch_end}) | URL ${chk.status} ===`);
  messages.forEach((m, i) => { console.log(`<<<MSG${i + 1}>>>`); console.log(m); });
  console.log('<<<END>>>');

  d.pending = item.idx;
  L.writeJson(file, d);
  console.log(`(pending=${item.idx}，发送完成后执行 node next.js --commit)`);
})();
