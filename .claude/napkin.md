# Napkin Runbook

## Curation Rules
- Re-prioritize on every read.
- Keep recurring, high-value notes only.
- Max 10 items per category.
- Each item includes date + "Do instead".

## Execution & Validation (Highest Priority)
1. **[2026-12-27] The full build cannot reach the database from a cloud session**
   Do instead: run lint, types and tests here, and read the build result on the pull request. Prerendering stops on the Supabase host name.
2. **[2026-12-27] `npm ci` stops with 403 on cdn.sheetjs.com in a cloud session**
   Do instead: install with `xlsx` 0.18.5 from npm in `package.json` and the lock file, then restore both files before you commit.
3. **[2026-12-27] Vite fails with EAFNOSUPPORT on `::` in a cloud session**
   Do instead: start it with `--host 127.0.0.1`.

## Domain Behavior Guardrails
1. **[2026-12-27] `lead_converted_to_user` was sent at every start before the fix**
   Do instead: count `converted_user_id` in `public_leads` for older periods.
2. **[2026-12-27] Long choices push the button out of reach on a phone**
   Do instead: measure where the main button sits at 390 px before and after a change.
