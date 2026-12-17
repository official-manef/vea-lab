# Raw file reliability protocol 1

Offline kit with no new model results. [Three Files](../v3_3/README.md) is frozen separately.

## Locked design

Run `python3 suite.py dry-run`, `python3 -m unittest` and `python3 suite.py schedule` in this folder. SHA-256 covers these rules, generators, prompts, references, scoring code and order. Version changes separately. Only expose the public prompt and condition guidance to the participant.

30 cases per format with ten per difficulty. HTML varies controls, submission, required fields and constraints. Funnel tasks vary windows, boundaries, ordering, duplicates and cutoff. SRT varies timestamps, cuts, order, cue counts and multiline text. The seeded schedule rotates three conditions through all three positions across three repeats per case. This gives 810 planned observations per model configuration.

Use fresh contexts. Freeze the model snapshot, provider, effort, runtime, system instructions, sampling, token and time caps, seed schedule and revision before collecting responses. Match them across conditions. Include all runtime settings in an immutable runtime identifier. Use core `be37ad00463a83197675e794849f5c81247a2f4b`.

- **base** receives the prompt alone.
- **guide** adds only the public body of vea-code-frontend, vea-data-funnel or vea-video-caption according to format.
- **adaptive** uses `vea adapt` with exact model key, matching format and task type "signup form", "conversion funnel" or "shift captions". Load planned stages in order and apply the final raw instruction once, last. Save the first response unchanged. On structural failure allow one correction with only the validator diagnostic and original request. Save it separately and include its resources. Never give oracle feedback.

## Offline import

Run `python3 suite.py score FILE.jsonl` on synthetic observations. One JSON object per slot with manifest (hash), task (e.g. html-easy-00), repeat (0–2), arm, model, effort, runtime, revision (core SHA), status and raw (unchanged string, including empty). Set status to ok for completed responses. Optional repaired is separate. Use transport with neither output for provider failure. Keep files local.

Optional metrics are elapsed_ms, uncached_input, cached_input, output_tokens, billed_usd and retries for the full slot including failures. Count cached input once. Use actual billing receipts only. Omit missing values. Each metric has its own n.

## Reading results

Five static checks per output. Parse failures and fences score zero. See score.py for exact rules. These checks cannot establish visual quality, accessibility, model superiority or safety. The raw pass count requires all five checks. Repair counts cover only submitted repairs. Report missing slots and transport errors separately. Within each model configuration and format, subtract base points per matched repeat, average within task and weight each represented task equally. Wins, ties, losses and a seeded 2,000-draw percentile interval across task means (at least two required) describe this task set. Missing observations and correlated templates can bias estimates.
