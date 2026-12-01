# code-sync

A local bridge from a **DSH desktop session** to **QQ**.

## What it does

- Finds the newest `session.v4.jsonl.zstd` under `sessionRoot`.
- On each `turn/end`, takes the last assistant message that contains only text (no `tool-call`).
- Sends it to QQ through the official active-message API:
  - `POST https://bots.qq.com/app/getAppAccessToken`
  - `POST https://api.bot.qq.com/v2/users/{openid}/messages`
- Only forwards **window-originated** turns. DSH window user messages carry `source.rpcId` (and usually `clientTimeZone`); QQ-originated messages do not. This avoids duplicating replies that the DSH QQ plugin already sends for QQ-originated turns.
- Keeps state in `qq-sync-state.json` and appends to `qq-sync.log`.
- Splits long answers into chunks (`maxChunkChars`, default 1800).

## Requirements

- Node 22+ (`zlib.zstdDecompressSync`, native `fetch`).
- A QQ bot with permission to send active C2C messages.
- The target QQ user's openid.

## Run

```bash
cp config.example.json config.json
# edit config.json
node qq-sync-monitor.js
```

Environment overrides:

| Variable | Meaning |
| --- | --- |
| `QQ_SYNC_CONFIG` | Path to config.json |
| `QQ_SYNC_STATE` | Path to state file |
| `QQ_SYNC_LOG` | Path to log file |
| `QQ_SYNC_POLL_MS` | Poll interval, default 2000 |

## Windows autostart

`Startup\QQ-Sync.vbs`:

```vbscript
Set sh = CreateObject("WScript.Shell")
sh.Run """C:\Program Files\nodejs\node.exe"" ""C:\path\to\qq-sync-monitor.js""", 0, False
```

## Notes

- The monitor is read-only with respect to the DSH session file.
- It does not modify the DSH QQ plugin. The plugin's own outbound path is separate.
- If you also apply `../patches/qqbot-record-from-prefs-0.5.5.patch`, the plugin and the monitor can both send window-originated turns. Pick one path.
- QQ active-message quotas and per-inbound reply limits apply; see `../docs/qq-limits.md`.
