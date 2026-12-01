// 抓取金融源 + 科技源 -> pipeline/items.json（仅元数据，不存全文正文）
// source_type: finance / tech；下游 init-daily 按「金融 / 科技 / 金融+科技」各挑 1 条
const fs = require('fs');
const path = require('path');
const RAW = path.join(__dirname, 'raw');
fs.mkdirSync(RAW, { recursive: true });

const UA = 'NorthstarFin/1.0';

const SOURCES = [
  { id: 'bis',  name: 'BIS',             lang: 'en', type: 'rss',  source_type: 'finance', url: 'https://www.bis.org/doclist/all_pressrels.rss' },
  { id: 'fed',  name: 'Federal Reserve', lang: 'en', type: 'rss',  source_type: 'finance', url: 'https://www.federalreserve.gov/feeds/press_all.xml' },
  { id: 'boe',  name: 'Bank of England', lang: 'en', type: 'rss',  source_type: 'finance', url: 'https://www.bankofengland.co.uk/rss/news' },
  { id: 'ecb',  name: 'ECB',             lang: 'en', type: 'rss',  source_type: 'finance', url: 'https://www.ecb.europa.eu/rss/press.html' },
  { id: 'sec',  name: 'US SEC',          lang: 'en', type: 'rss',  source_type: 'finance', url: 'https://www.sec.gov/rss/news/press.xml' },
  { id: 'pbc',  name: 'PBOC',            lang: 'zh', type: 'pbc',  source_type: 'finance', url: 'https://www.pbc.gov.cn/goutongjiaoliu/113456/113469/index.html' },
  { id: 'csrc', name: 'CSRC',            lang: 'zh', type: 'csrc', source_type: 'finance', url: 'https://www.csrc.gov.cn/searchList/a1a078ee0bc54721ab6b148884c784a8?_isAgg=true&_isJson=true&_pageSize=30&_template=index&_rangeTimeGte=&_channelName=&page=1' },
  { id: 'pcac', name: 'PCAC',            lang: 'zh', type: 'pcac', source_type: 'finance', url: 'https://www.pcac.org.cn/pcac/xhdt/xhyw/index.html' },
  // ---- 科技源（2026-12-01 验证：6/6 HTTP 200 且能解析出条目） ----
  { id: 'hf',     name: 'Hugging Face Blog',       lang: 'en', type: 'rss', source_type: 'tech', url: 'https://huggingface.co/blog/feed.xml' },
  { id: 'tc',     name: 'TechCrunch',              lang: 'en', type: 'rss', source_type: 'tech', url: 'https://techcrunch.com/feed/' },
  { id: 'verge',  name: 'The Verge',               lang: 'en', type: 'rss', source_type: 'tech', url: 'https://www.theverge.com/rss/index.xml' },
  { id: 'openai', name: 'OpenAI News',             lang: 'en', type: 'rss', source_type: 'tech', url: 'https://openai.com/news/rss.xml' },
  { id: 'dm',     name: 'Google DeepMind Blog',    lang: 'en', type: 'rss', source_type: 'tech', url: 'https://deepmind.google/blog/rss.xml' },
  { id: 'mittr',  name: 'MIT Technology Review',   lang: 'en', type: 'rss', source_type: 'tech', url: 'https://www.technologyreview.com/feed/' },
];

const dec = (s) => String(s || '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&');
const strip = (s) => dec(String(s || '').replace(/<!\[CDATA\[|\]\]>/g, '')).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const tag = (b, n) => { const m = new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, 'i').exec(b); return m ? m[1] : null; };
const toIso = (raw) => { const t = Date.parse(raw); return isNaN(t) ? null : new Date(t).toISOString(); };

function parseRss(xml) {
  const out = []; const re = /<(item|entry)\b[\s\S]*?<\/\1>/gi; let m;
  while ((m = re.exec(xml))) {
    const b = m[0];
    const title = strip(tag(b, 'title'));
    let link = strip(tag(b, 'link'));
    if (!/^https?:/.test(link)) { const lm = /<link[^>]*href="([^"]+)"/i.exec(b); if (lm) link = lm[1]; }
    const rawDate = strip(tag(b, 'pubDate') || tag(b, 'dc:date') || tag(b, 'date') || tag(b, 'published') || tag(b, 'updated') || '');
    const desc = strip(tag(b, 'description') || tag(b, 'summary') || '');
    const iso = toIso(rawDate);
    const hasTime = /(\d{1,2}:\d{2})|T\d{2}:\d{2}/.test(rawDate) && !!iso && !iso.endsWith('T00:00:00.000Z');
    out.push({ title, link, rawDate, hasTime, published: iso, desc: desc.slice(0, 500) });
  }
  return out;
}

function parsePbc(html) {
  const out = [];
  const re = /<a[^>]+href="([^"]+)"[^>]*?\stitle="([^"]*)"[^>]*>[^<]*<\/a>[\s\S]{0,200}?class="hui12"[^>]*>(\d{4}-\d{2}-\d{2})</g;
  let m;
  while ((m = re.exec(html))) {
    out.push({ title: dec(m[2]).trim(), link: new URL(m[1], 'https://www.pbc.gov.cn').href, rawDate: m[3], hasTime: false, published: toIso(m[3] + 'T00:00:00+08:00'), desc: '' });
  }
  return out;
}

function parsePcac(html) {
  const out = [];
  const re = /<a[^>]+href="([^"]+)"[^>]*?\stitle="([^"]*)"[^>]*>[^<]*<\/a>[\s\S]{0,300}?<span>(\d{4}-\d{2}-\d{2})<\/span>/g;
  let m;
  while ((m = re.exec(html))) {
    const after = html.slice(m.index + m[0].length, m.index + m[0].length + 600);
    const sm = /<p class="wyhdt-zy">([\s\S]{0,300}?)<\/p>/.exec(after);
    out.push({ title: dec(m[2]).trim(), link: new URL(m[1], 'https://www.pcac.org.cn').href, rawDate: m[3], hasTime: false, published: toIso(m[3] + 'T00:00:00+08:00'), desc: sm ? strip(sm[1]).slice(0, 300) : '' });
  }
  return out;
}

function parseCsrc(json) {
  const j = JSON.parse(json);
  return (j.data.results || []).map((r) => ({
    title: r.title, link: 'https:' + r.url, rawDate: r.publishedTimeStr, hasTime: true,
    published: toIso(r.publishedTimeStr.replace(' ', 'T') + '+08:00'),
    desc: strip(r.memo || '').slice(0, 400),
  }));
}

(async () => {
  const all = []; const report = [];
  for (const s of SOURCES) {
    const rec = { id: s.id, name: s.name, source_type: s.source_type, url: s.url, status: null, contentType: null, bytes: 0, items: 0, error: null, latest: null };
    try {
      const r = await fetch(s.url, { headers: { 'user-agent': UA, accept: '*/*' }, redirect: 'follow', signal: AbortSignal.timeout(30000) });
      const txt = await r.text();
      rec.status = r.status; rec.contentType = r.headers.get('content-type'); rec.bytes = Buffer.byteLength(txt);
      fs.writeFileSync(path.join(RAW, s.id + '.txt'), txt, 'utf8');
      let items = [];
      if (s.type === 'rss') items = parseRss(txt);
      else if (s.type === 'pbc') items = parsePbc(txt);
      else if (s.type === 'pcac') items = parsePcac(txt);
      else if (s.type === 'csrc') items = parseCsrc(txt);
      rec.items = items.length;
      for (const it of items) all.push({ source_id: s.id, source_name: s.name, source_type: s.source_type, lang: s.lang, ...it });
      const dated = items.filter((i) => i.published).sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
      rec.latest = dated[0] ? dated[0].published : null;
      if (r.status !== 200) rec.error = 'HTTP ' + r.status;
    } catch (e) { rec.error = e.name + ': ' + e.message; }
    report.push(rec);
    console.log(`${s.id.padEnd(6)} ${s.source_type.padEnd(7)} ${String(rec.status).padEnd(4)} ${String(rec.items).padEnd(5)} ${rec.latest || '-'}  ${rec.contentType || rec.error || ''}`);
  }
  fs.writeFileSync(path.join(__dirname, 'items.json'), JSON.stringify({ generatedAt: new Date().toISOString(), ua: UA, sources: report, items: all }, null, 2), 'utf8');
  console.log('\nitems total:', all.length, '-> pipeline/items.json');
})();
