# Pitfalls found while building this

## 1. DSH outbound silently drops restored-session replies

`@tencent-connect/dsh-qqbot@0.5.5`:

```js
const record = this.manager.findBySessionId(session.header.id);
if (record === undefined) return;
```

The record is created by an inbound QQ message. After a DSH restart, a restored
desktop session has no record, so every window-originated reply is dropped
without an error. Two options:

- the local monitor in `code-sync/` (tested; no plugin edits);
- the experimental `record-from-prefs` patch (plugin-side; active-message path).

Do not run both for the same bot/session.

## 2. Starting a background DSH instance from a DSH subprocess

A command like:

```powershell
Start-Process -FilePath start-finance.cmd -WindowStyle Hidden
```

run through a DSH subprocess can be killed when the parent command exits. The
symptom is confusing: the bot profile/persona still exists, the log shows
`Bot ready!`, but the port is not listening and the bot does not reply.

Use a detached Startup VBS instead:

```vbscript
Set sh = CreateObject("WScript.Shell")
sh.Run """" & path & """", 0, False
```

and verify with the actual port, not only the log line.

## 3. A caption sidecar needs the sender patch

Writing `<image>.caption.txt` is not enough. The unpatched `send-media.js` sends
the image without reading the sidecar, and `bootstrap.js` drops the `opts`. The
result is "image arrived, comment missing". Apply the caption patch to the
profile that actually runs the bot, restart that instance, and test one image.

## 4. Evicted wallpapers leave orphan captions

If a wallpaper pool deletes an image but keeps `<image>.caption.txt`, a visual
agent can later read the orphan caption and hit `FS_NOT_FOUND`. Eviction should
delete both the image and its sidecar. A periodic cleanup should move orphan
captions out of the pool.

## 5. Different bots need different appIds

An appId has one gateway connection. Two instances with the same appId flap
online/offline. Before killing a process, inspect its command line/profile:
`finance --port 8791` is not a duplicate code instance.

## 6. Session files are zstd JSONL

`session.v4.jsonl.zstd` can be decompressed with `zlib.zstdDecompressSync` on
Node 22+. The final visible reply is normally the last `assistant/message`
without a `tool-call` block. Turns with only tool calls have no text answer.
