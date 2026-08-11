# Knowledge folder — account reference for Goose

Drop files here and Goose uses them as authoritative context during a live call,
alongside the meeting transcript. Good for the account knowledge that isn't said
out loud on the call.

## What to add
- Account notes and context, org charts, prior-call history
- Call scripts, discovery guides, objection-handling battlecards
- Pricing sheets, packaging, policies, terms
- Competitor comparisons, playbooks, FAQs

## Supported formats (read as text)
`.md  .txt  .csv  .tsv  .json  .yaml  .yml  .log  .html`

Other formats (PDF, Word, etc.) are skipped — export or paste them as
text/markdown to include them.

## Notes
- Use clear file names — Goose cites the file it draws from.
- Keep individual files focused; very large files are truncated to fit context.
- Files update live: edit here and the next question uses the new content.
- This README is ignored, so it won't clutter Goose's context.
- Everything else you add here is git-ignored, so account material stays local.

Configure the folder path with `GOOSE_KNOWLEDGE_DIR`; disable loading with
`GOOSE_KNOWLEDGE_ENABLED=false`.
