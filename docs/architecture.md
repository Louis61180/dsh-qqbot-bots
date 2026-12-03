# Architecture

```text
QQ user
  |
  |  (Tencent QQ platform)
  v
DSH QQ plugin (im-qqbot) ---> DSH agent (desktop window or headless instance)
  |                              |
  |  passive replies             |  session.v4.jsonl.zstd
  |  for QQ-originated turns     v
  |                         code-sync monitor
  |                              |
  |  active-message API          |  active-message API
  +------------------------------+
```

## Three bots, one pattern

- **code** — a DSH desktop window. The monitor reads the desktop session and
  pushes window-originated final answers to QQ.
- **finance** — a headless DSH instance on a small Linux server under systemd
  (`dsh-finance.service`). A daily pipeline produces terms and cards; the QQ
  plugin sends them as normal replies. The Windows PC can be off.
- **aesthetic** — a headless DSH instance. A visual-inspiration workflow writes
  an image plus a caption sidecar; the patched media sender attaches the
  caption to the image message.

## Cloud + local split

```text
Windows PC                          Linux server (systemd)
  code (DSH window) + monitor         finance (headless DSH)
  aesthetic (8790)                     |  @tencent-connect/dsh-qqbot
        |                              v
        +---- QQ (Tencent) <----------+
```

One appId = one connection. Keep `finance-cloud.marker` on Windows so the local
finance start cannot steal the cloud appId; see `docs/cloud-hybrid.md` for the
fallback procedure.

## Why a monitor instead of only the plugin

The plugin's outbound router only forwards an assistant message if it can find
an in-memory `record` for the session. The record is created by an inbound QQ
message. A desktop session restored after a DSH restart has no record, so its
replies are dropped silently. The monitor reads the session file directly and
sends through the official API; it does not depend on the plugin's record.

## Why a caption sidecar

The QQ media sender sends an image and text as separate calls. To put an image
and its five-line critique in one bubble, the caption is written to
`<image>.caption.txt`; the patched sender reads it and passes it as the media
message's `content`.

## Boundaries

- The monitor is read-only with respect to DSH session files.
- No credentials, sessions, scraped bodies or personal configs live in this
  repository.
- The plugin patches are local and version-specific; upgrades require a recheck.
