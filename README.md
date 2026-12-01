# DSH × QQ Bots

Local glue for running QQ bots on top of **DeepSeek Harness (DSH)**.

| Bot | Role | What it does |
| --- | --- | --- |
| `code` | 小码 | Bridges a DSH desktop session to QQ: every completed, window-originated answer is pushed to QQ. |
| `finance` | 金融科技 | Curates 5 terms + 3 categorized items per day from official sources. |
| `aesthetic` | 审美 | Sends visual-inspiration cards with five-line critiques, wallpapers and image notes. |

The interesting part is not the bots — it is the glue.

## What is in here

- **`code-sync/`** — a Node 22+ monitor that watches the newest DSH session file and forwards the final text-only assistant message to QQ via the official active-message API. It only forwards **window-originated** turns; QQ-originated turns are already answered by the DSH QQ plugin, so forwarding them would duplicate.
- **`finance-pipeline/`** — a small Node pipeline: pull metadata from 14 official finance/tech feeds → curate content → URL-check → render daily cards and five terms → track send state.
- **`patches/`** — two patches for `@tencent-connect/dsh-qqbot@0.5.5`:
  - `qqbot-caption-sidecar-0.5.5.patch`: attach `<image>.caption.txt` as the same message's text (one image + its five-line critique in one bubble).
  - `qqbot-record-from-prefs-0.5.5.patch`: experimental; rebuild a lightweight record from `model-prefs.json` so DSH window replies can route through the plugin after a restart. The monitor is the tested path; this patch is kept for reference.
- **`docs/`** — architecture, QQ platform limits, and the pitfalls found while building this.

## Showcase

Real-machine screenshots from a Windows machine running all three bots on DSH. The bot names in the window titles match the roles above.

**Aesthetic bot** — one image + a five-line critique in a single bubble:

![Aesthetic bot: Met Museum Daumier print with a three-part magazine critique](docs/screenshots/aesthetic-met-print-layout.jpg)
![Aesthetic bot: sea photography critique](docs/screenshots/aesthetic-photo-critique.jpg)

**Finance bot** — fact/opinion split, glossary terms and a thinking question for every item:

![Finance bot: CSRC regulatory item and Anthropic encryption item](docs/screenshots/fintech-01-02-csrc-anthropic.jpg)
![Finance bot: Allstate outage item with resilience / RTO glossary and state-machine closeout](docs/screenshots/fintech-03-allstate-rto.png)

**Code bot** — DSH tutoring answers pushed to QQ, including segmented sync:

![Code bot: selection sort explanation and template](docs/screenshots/code-selection-sort-p1093.jpg)
![Code bot: turn 22 segmented sync, P1739 bracket matching](docs/screenshots/code-sync-turn22-p1739.png)

## Why

DSH's QQ plugin (0.5.5) creates an in-memory `record` only when a QQ message arrives. After a DSH restart, a restored desktop session has no record, so `outbound.route()` returns early and the reply is silently dropped. The monitor bypasses that by reading the session file and sending directly through the official API, without touching the plugin. The caption patch solves a second, unrelated problem: the QQ media sender otherwise sends an image with no text attached.

## Quick start

### 1. Code sync

```bash
cd code-sync
cp config.example.json config.json
# fill appId / clientSecret / openid / sessionRoot
node qq-sync-monitor.js
```

`sessionRoot` is the DSH workspace session folder, for example:

```text
C:/Users/you/.dsh/sessions/--C-Users-you-.dsh-code-workspace--
```

The monitor keeps `qq-sync-state.json` and `qq-sync.log` next to itself. For autostart on Windows, put a hidden VBS in the Startup folder:

```vbscript
Set sh = CreateObject("WScript.Shell")
sh.Run """C:\Program Files\nodejs\node.exe"" ""C:\path\to\qq-sync-monitor.js""", 0, False
```

### 2. Finance pipeline

```bash
cd finance-pipeline
node build-items.js                 # fetch metadata into items.json
# curate content.json (category / fact / view / gloss / why / fintech / question)
node init-daily.js --max 3
node terms.js
node next.js                         # after the user replies "继续"
```

For a demo without fetching, copy `items.example.json` to `items.json` and `content.example.json` to `content.json`.

### 3. Patches

Apply from the plugin package root:

```bash
git apply -p1 /path/to/qqbot-caption-sidecar-0.5.5.patch
```

## Security

This repo deliberately contains **no** credentials, no DSH session files, no scraped article bodies, no QQ openids, and no personal configs. `config.json`, state files, logs, `items.json`, daily state, wallpapers and role presets are gitignored. The monitor reads credentials from the local `config.json` at runtime only.

## Limitations

- QQ passive replies are limited per inbound message; the active-message API has its own quota. The monitor logs failures instead of retrying blindly.
- The caption patch is a local patch to a third-party package. A plugin upgrade will overwrite it; reapply and re-test.
- The record-from-prefs patch is experimental and was not the chosen production path.
- The monitor only forwards final text-only assistant messages; tool-call turns are skipped by design.

## License

MIT for this repository's code. The patches are derivative works of `@tencent-connect/dsh-qqbot`; follow the upstream package's license when redistributing them.
