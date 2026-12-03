# Cloud + local hybrid deployment

Status: 2026-12. The **finance** bot runs headless on a small Linux server under
systemd, so it keeps answering when the Windows PC is off. The **code** (小码)
and **aesthetic** (审美) bots stay on Windows because they depend on the DSH
desktop window / Windows-specific workflows.

## Split

| Bot | Where | Why |
| --- | --- | --- |
| finance | Linux server, `dsh-finance.service` | the daily pipeline is self-contained; it must answer when the PC is off |
| code (小码) | Windows, DSH desktop + `code-sync/` monitor | answers are generated in the DSH window |
| aesthetic (审美) | Windows, port 8790 | image / wallpaper workflow is Windows-specific |

## Cloud layout

- Node 24 + DSH headless; `DSH_HOME=/opt/dsh/finance`.
- Profile `finance` bundles `@tencent-connect/dsh-qqbot`. The appId/AppSecret
  live in the profile's `cordis.patch.yml` — never commit that file.
- `DEEPSEEK_API_KEY` lives in `/opt/dsh/finance/.env` (chmod 600);
  `.credentials.yaml` must also be chmod 600.
- QQ port 8791 is bound to `127.0.0.1` on the server; manage it through SSH.
- `dsh-finance.service` (see `systemd/`) is enabled at boot with
  `Restart=always`, `RestartSec=10`, and `MemoryMax=650M`.
- Optional watchdog: `systemd/dsh-finance-watchdog.sh` + cron every 15 minutes
  checks for an ESTABLISHED connection to Tencent and restarts on loss.

## One appId, one connection (split-brain guard)

The same QQ bot appId must have exactly one active connection. Do **not** run
the local finance instance while the cloud service is running.

On the Windows side, keep `finance-cloud.marker` next to `start-finance.cmd`.
The start script exits early when the marker exists, so a login autostart or a
manual double-click cannot steal the appId from the cloud.

Marker example:

```text
finance runs on <CLOUD_SERVER_IP>; local start is disabled to avoid appId split-brain.
To fall back: stop the cloud service, delete this file, then start the local instance.
```

To fall back to the local instance:

1. Stop the cloud service (`systemctl stop dsh-finance`; disable it if needed).
2. Delete `finance-cloud.marker`.
3. Start the local instance with `start-finance.cmd`.

Never keep both running.

## Sanitization rules

- Public files use `<CLOUD_SERVER_IP>` instead of the real public IP.
- Never commit SSH keys, DeepSeek API keys, QQ AppSecrets, openids, `.env`
  files, `cordis.patch.yml`, or runtime daily JSON.
- Check `git diff` for the real IP and secrets before every push.
