#!/usr/bin/env node
'use strict';

/**
 * DSH → QQ bridge.
 *
 * Watches the newest DSH session file, and whenever a turn ends, forwards the
 * final text-only assistant message to QQ via the official active-message API.
 *
 * Design choices (see ../docs/pitfalls.md):
 * - Only window-originated user messages are forwarded. Messages that came from
 *   QQ already get a passive reply from the DSH QQ plugin, so forwarding them
 *   again would duplicate.
 * - The DSH QQ plugin (0.5.5) drops outbound messages for sessions that have no
 *   in-memory record. This monitor bypasses that by sending directly through the
 *   official API, without modifying the plugin.
 * - The monitor never sends secrets to disk. config.json is gitignored.
 *
 * Requires Node 22+ (zlib.zstdDecompressSync, fetch).
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const CONFIG_PATH = process.env.QQ_SYNC_CONFIG || path.join(__dirname, 'config.json');
const STATE_FILE = process.env.QQ_SYNC_STATE || path.join(__dirname, 'qq-sync-state.json');
const LOG_FILE = process.env.QQ_SYNC_LOG || path.join(__dirname, 'qq-sync.log');
const LOCK_FILE = path.join(__dirname, '.qq-sync.lock');

function log(message) {
    const line = `${new Date().toISOString()} ${message}`;
    try { console.log(line); } catch {}
    try { fs.appendFileSync(LOG_FILE, line + '\n', 'utf8'); } catch {}
}

function readConfig() {
    const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    for (const key of ['appId', 'clientSecret', 'openid', 'sessionRoot']) {
        if (!cfg[key]) throw new Error(`config.json missing "${key}"`);
    }
    cfg.pollMs = Number(cfg.pollMs || process.env.QQ_SYNC_POLL_MS || 2000);
    cfg.maxChunkChars = Number(cfg.maxChunkChars || 1800);
    return cfg;
}

function latestSession(root) {
    let best = null;
    for (const entry of fs.readdirSync(root)) {
        if (!entry.startsWith('session-')) continue;
        const file = path.join(root, entry, 'session.v4.jsonl.zstd');
        if (!fs.existsSync(file)) continue;
        const mtimeMs = fs.statSync(file).mtimeMs;
        if (!best || mtimeMs > best.mtimeMs) best = { file, mtimeMs };
    }
    return best;
}

function readEvents(file) {
    const text = zlib.zstdDecompressSync(fs.readFileSync(file)).toString('utf8');
    return text.trim().split('\n').map((line) => {
        try { return JSON.parse(line); } catch { return null; }
    }).filter(Boolean);
}

function assistantText(event) {
    if (event.type !== 'assistant/message') return '';
    const blocks = event.data?.message?.content || [];
    if (blocks.some((b) => b.type === 'tool-call')) return '';
    return blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
}

function userText(event) {
    if (event.type !== 'user/message') return '';
    const blocks = event.data?.content || [];
    return blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
}

function isNoiseUser(text) {
    return /^<system-reminder>/.test(text)
        || /^Time sampled while preparing turn/.test(text)
        || /^Browser time zone/.test(text)
        || /^Elapsed since the previous/.test(text);
}

function isRealUser(event) {
    if (event.data?.source?.kind !== 'user') return false;
    const text = userText(event);
    return Boolean(text) && !isNoiseUser(text);
}

// DSH window-originated user messages carry an rpcId (and usually clientTimeZone).
// QQ-originated messages do not.
function isWindowUser(event) {
    const source = event.data?.source;
    return Boolean(source?.rpcId || source?.clientTimeZone);
}

function findLast(arr, pred) {
    for (let i = arr.length - 1; i >= 0; i--) if (pred(arr[i])) return arr[i];
    return null;
}

function splitText(text, limit) {
    const out = [];
    let current = '';
    for (const line of text.split('\n')) {
        const candidate = current ? `${current}\n${line}` : line;
        if (candidate.length > limit && current) {
            out.push(current);
            current = line;
        } else {
            current = candidate;
        }
    }
    if (current) out.push(current);
    return out;
}

let token = null;
let tokenExp = 0;

async function getToken(cfg) {
    if (token && Date.now() < tokenExp) return token;
    const res = await fetch('https://bots.qq.com/app/getAppAccessToken', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appId: cfg.appId, clientSecret: cfg.clientSecret }),
    });
    const json = await res.json().catch(() => ({}));
    const value = json.access_token || json.accessToken;
    if (!res.ok || !value) throw new Error(`token request failed: HTTP ${res.status}`);
    token = value;
    const expiresIn = Number(json.expires_in || json.expiresIn || 0);
    tokenExp = Date.now() + (expiresIn > 60 ? (expiresIn - 60) * 1000 : 50 * 60 * 1000);
    return token;
}

async function sendQQ(cfg, text) {
    const tok = await getToken(cfg);
    const chunks = splitText(text, cfg.maxChunkChars);
    for (let i = 0; i < chunks.length; i++) {
        const prefix = chunks.length > 1 ? `[${i + 1}/${chunks.length}] ` : '';
        const res = await fetch(`https://api.bot.qq.com/v2/users/${encodeURIComponent(cfg.openid)}/messages`, {
            method: 'POST',
            headers: {
                Authorization: `QQBot ${tok}`,
                'Content-Type': 'application/json',
                'X-Union-Appid': cfg.appId,
            },
            body: JSON.stringify({
                content: prefix + chunks[i],
                msg_type: 0,
                msg_seq: Math.floor(Math.random() * 1000000) + 1,
            }),
        });
        const body = await res.text();
        if (!res.ok) {
            if (res.status === 401) token = null;
            throw new Error(`QQ send failed: HTTP ${res.status} ${body.slice(0, 200)}`);
        }
        log(`QQ sent ${i + 1}/${chunks.length}`);
    }
}

function loadState() {
    try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch { return {}; }
}

function saveState(state) {
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
}

let state = loadState();

async function tick() {
    const cfg = readConfig();
    const latest = latestSession(cfg.sessionRoot);
    if (!latest) return;

    let events;
    try { events = readEvents(latest.file); } catch (e) {
        log(`session read failed: ${e.message}`);
        return;
    }
    const lines = events.length;

    if (!state.file || state.file !== latest.file) {
        state = {
            file: latest.file,
            lines,
            processedTurns: events
                .filter((e) => e.type === 'turn/end')
                .map((e) => e.data?.turn)
                .filter((x) => x !== undefined),
        };
        saveState(state);
        log(`init ${latest.file} lines=${lines} processed=${state.processedTurns.length}`);
        return;
    }

    if (lines < state.lines) {
        state.lines = lines;
        state.processedTurns = events
            .filter((e) => e.type === 'turn/end')
            .map((e) => e.data?.turn)
            .filter((x) => x !== undefined);
        saveState(state);
        log(`session shrunk, reset lines=${lines}`);
        return;
    }
    if (lines === state.lines) return;

    const newEvents = events.slice(state.lines);
    state.lines = lines;
    const newTurns = newEvents
        .filter((e) => e.type === 'turn/end')
        .map((e) => e.data?.turn)
        .filter((x) => x !== undefined);

    for (const turn of newTurns) {
        if (state.processedTurns.includes(turn)) continue;
        const endIndex = events.findIndex((e) => e.type === 'turn/end' && e.data?.turn === turn);
        const before = endIndex >= 0 ? events.slice(0, endIndex + 1) : events;
        const answerEvent = findLast(before, (e) => e.data?.turn === turn && assistantText(e));
        const answer = answerEvent ? assistantText(answerEvent) : '';
        if (!answer) {
            state.processedTurns.push(turn);
            saveState(state);
            log(`turn ${turn}: no text answer`);
            continue;
        }
        const userEvent = findLast(before.filter((e) => e.type === 'user/message'), isRealUser);
        if (userEvent && !isWindowUser(userEvent)) {
            state.processedTurns.push(turn);
            saveState(state);
            log(`skip turn ${turn}: QQ-originated (plugin replies itself)`);
            continue;
        }
        const question = userEvent ? userText(userEvent).slice(0, 300) : '';
        const message = `【DSH 同步 · 第 ${turn} 轮】\n${question ? `Q: ${question}\n` : ''}A:\n${answer}`;
        try {
            await sendQQ(cfg, message);
            state.processedTurns.push(turn);
            saveState(state);
            log(`sent turn ${turn} len=${answer.length}`);
        } catch (e) {
            log(`send turn ${turn} failed: ${e.message}`);
        }
    }
    saveState(state);
}

function acquireLock() {
    try {
        if (fs.existsSync(LOCK_FILE)) {
            const pid = parseInt(fs.readFileSync(LOCK_FILE, 'utf8'), 10);
            if (pid) {
                try { process.kill(pid, 0); log(`already running pid=${pid}`); process.exit(0); } catch {}
            }
        }
        fs.writeFileSync(LOCK_FILE, String(process.pid), 'utf8');
    } catch (e) {
        log(`lock failed: ${e.message}`);
    }
}

process.on('exit', () => { try { fs.unlinkSync(LOCK_FILE); } catch {} });

(async () => {
    acquireLock();
    log('monitor start');
    while (true) {
        try { await tick(); } catch (e) { log(`tick error: ${e.message}`); }
        const cfg = (() => { try { return readConfig(); } catch { return {}; } })();
        await new Promise((r) => setTimeout(r, cfg.pollMs || 2000));
    }
})();
