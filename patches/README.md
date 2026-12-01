# patches for `@tencent-connect/dsh-qqbot@0.5.5`

These are local patches, not a fork. Tested against `0.5.5`.

## 1. Caption sidecar

`qqbot-caption-sidecar-0.5.5.patch`

- Reads `<image full path>.caption.txt` in `lib/media/send-media.js`.
- Passes the text as `opts.content` through `lib/gateway/bootstrap.js` so the
  image and its five-line critique arrive in the same QQ message.
- Back up the two files first; a plugin upgrade will overwrite the patch.

Apply from the plugin package root:

```bash
git apply -p1 /path/to/qqbot-caption-sidecar-0.5.5.patch
```

## 2. Record from prefs (experimental)

`qqbot-record-from-prefs-0.5.5.patch`

- Adds `recordFromPrefs(sessionId)` to `lib/session/session-manager.js`.
- Makes `lib/transport/outbound.js` fall back to it when `findBySessionId`
  returns `undefined`.
- Adds an `onToolResult` guard for the lightweight record (`agent === undefined`).

Why: the plugin only creates an in-memory record on a QQ inbound message. After
a DSH restart, a restored desktop session has no record, so
`outbound.route()` returns before sending anything.

Caveat: the derived record has no `msgId`, so sends go through the active-message
path. The tested production path in this repo is the monitor in `code-sync/`.
Do not run both the patch and the monitor for the same bot/session.

Apply from the plugin package root:

```bash
git apply -p1 /path/to/qqbot-record-from-prefs-0.5.5.patch
```

## Upgrades

Both patches are local edits to `node_modules`/profile packages. After an
upgrade, check whether the patch still applies (`git apply --check`), reapply,
restart the DSH instance, and run a single image/text test.
