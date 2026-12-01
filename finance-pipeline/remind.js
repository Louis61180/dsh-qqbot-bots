// remind.js — 主理人当天第一次发消息时调用，输出一句提醒（无需提醒时不输出内容）
// 覆盖：今天完全没推 / 推了但没达到本批条数 / 本批已满但还有备选 / 全部发完
const path = require('path');
const fs = require('fs');
const L = require('./lib');

const ROOT = path.join(__dirname, '..');
const today = L.todayCst();
const file = path.join(ROOT, `fintech-daily-${today}.json`);

if (!fs.existsSync(file)) {
  console.log('📌 今天还没推「今日金融速览」。回「今日金融速览」我就开跑（抓取→选 6 条→先发 3 条）。');
  process.exit(0);
}

const d = L.readJson(file);
const sent = d.sent.length;
const left = Math.max(0, d.batch_end - sent);

if (sent === 0) {
  console.log(`📌 今天的候选已备好（共 ${d.total} 条，本批发 ${d.batch_end} 条），但还没开始发。回「继续」发第 1 条。`);
} else if (d.cursor > d.total) {
  console.log(`📌 今天 ${d.total} 条已全部发完，不需要再补。`);
} else if (left > 0) {
  console.log(`📌 今天已发 ${sent} 条，本批 ${d.batch_end} 条还差 ${left} 条。回「继续」接着发。`);
} else {
  console.log(`📌 本批 ${d.batch_end} 条已发完，今天还有 ${d.total - sent} 条备选。想接着看就回「再推送 ${Math.min(3, d.total - sent)} 条」。`);
}
