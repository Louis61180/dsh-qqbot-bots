# finance-pipeline

Daily fintech + tech curation with a small state machine.

## Flow

```text
build-items.js  ->  items.json (metadata only)
                        |
content.json    ->  curated: category / fact / view / gloss / why / fintech / question
                        |
init-daily.js   ->  fintech-daily-YYYY-MM-DD.json (3 items, URL-checked)
                        |
terms.js        ->  five terms (2 finance + 2 tech + 1 mixed)
                        |
next.js         ->  one card + comment + prompt per turn
```

## Files

| File | Purpose |
| --- | --- |
| `build-items.js` | Fetch 8 finance + 6 tech feeds; store metadata only. |
| `terms.json` | Term pool: finance / tech / mixed, with explanations. |
| `terms.js` | Deterministic daily selection (date-seeded), 30-day avoidance. |
| `init-daily.js` | Pick one item per category, URL-check, write the daily state. |
| `next.js` | Cursor/pending state machine; `--commit`, `--rollback`, `--extend`, `--status`. |
| `extra.js` | Append 2–3 on-demand items (“额外找”) to the existing daily file; extends `total`/`batch_end` but never touches `sent`/`cursor`/`pending`. |
| `lib.js` | Card / comment / prompt / term rendering; URL check. |
| `sources.yaml` | Source list, cadence, license notes. |
| `content.example.json` | Example curated entries. |
| `items.example.json` | Matching sample metadata for the example content. |

## Run

```bash
# demo without network
cp items.example.json items.json
cp content.example.json content.json
node init-daily.js --max 3
node terms.js --dry-run
node next.js --status

# live
node build-items.js
# ask your model to fill content.json from the daily candidates
node init-daily.js --max 3
node terms.js
# user replies "继续"
node next.js --commit
node next.js

# on-demand extra find (after the daily file exists)
# write extra-content.json with the same shape as content.json
node extra.js --max 3
node next.js
```

## Design notes

- `items.json` stores metadata and short descriptions only; it does not store full article bodies.
- Every link is checked with a 200 + same-URL test before an item enters the daily file.
- If a category is missing, the pipeline sends fewer items rather than substituting another category.
- Daily state lives in `fintech-daily-YYYY-MM-DD.json` (written one level up, at the repo root by default); it is gitignored.
- `extra.js` only appends: it never resets `sent`, `cursor`, or `pending`. It is safe to call repeatedly for unlimited “额外找”.
- The term pool uses a date seed, so a given day is reproducible; a 30-day used-terms file avoids immediate repeats.

## Config

`daily_target` / `daily_max` / `daily_terms` live in `sources.yaml`; the CLI flags (`--max`, `--batch`) override the defaults in `init-daily.js`.

## License / sources

Source license notes are in `sources.yaml`. Use official RSS/metadata, short original summaries and canonical links; do not reproduce article bodies.
