---
name: feedback_patterns
description: Durable project preferences and implementation gotchas
type: feedback
---

## Explicit permission to commit or push

**Run `git commit` or `git push` only when the user's current message explicitly authorizes that action for the work in question.** A standalone `push` authorizes one commit and push for the current task. A later task requires fresh permission. Follow the GitHub Actions deployment rules in [AGENTS.md](../../AGENTS.md).

## Project preferences

- Permanent band members stay in a song's roster even when all of their instruments are cleared. Guest rows can be removed in the song editor.
- In rehearsals, a played toggle applies to just the selected song. Keep that behavior independent of setlist stage marking.
- Use `overflow-x: clip` around sticky content. `overflow-x: hidden` can turn an ancestor into a scroll container and break sticky headers.
- Use the self-hosted Noto SVG workflow in [AGENTS.md](../../AGENTS.md#emoji--mandatory-rule) when introducing an emoji.
