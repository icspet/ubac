---
name: ubac-writing
description: Writing rules for every piece of Ubac text (UI copy, docs, specs, issues, commit messages, PR descriptions, review comments) so nothing reads as AI-generated. Load before writing or reviewing any text.
---

Write like a calm mountain guide who respects the reader's time. Catalan for UI, docs for Alex,
issues and reviews; English for code, comments and commit messages. `pnpm lint` runs
`scripts/check-writing.mjs`, which catches the mechanical tells; the rest is on you.

## Never

- **Middle dot as a separator** (`Ubac · Design`, `14 Dec · Alex`). Use a colon, a comma or two
  sentences. The dot is only for Catalan `l·l`.
- **Em dashes** (`—`). Use a comma, a colon, parentheses or a full stop. En dash only in ranges
  (`30–35°`).
- **Emoji**, decorative symbols, exclamation marks in UI, «Ups!», «èpic».
- **Stock AI phrasing**: delve, seamless, leverage, robust, cutting-edge, game-changer,
  elevate, unlock, empower, tapestry, testament to, in today's world, it's worth noting,
  whether you're... In Catalan: endinsa't, sense precedents, a l'era de, cal destacar que,
  en definitiva, experiència única, «no només X sinó també Y».
- **Inflated framing**: no "crucial", "key", "powerful", "comprehensive" unless you can say why
  in numbers. Say the fact instead: «Calcula el pendent en 12 ms per tessel·la», not «Càlcul
  ràpid i potent del pendent».
- **Rule of three by reflex** (three adjectives, three bullet benefits) and closing summaries
  that repeat what was just said.
- **Headings or bold on every line**, bullet lists for things that read better as one sentence.
- **Promising safety**: never «segur», «sense risc», «safe» about terrain (constitution I).
- **Vague attribution**: «els experts diuen», «molts usuaris». Name the source or drop it.

## Always

- Lead with the fact or the action. One idea per sentence. Short words.
- Numbers with units and in mono in the UI: `38°`, `2.430 m`, `12 ms`.
- Sentence case for titles and buttons. Verbs on buttons: «Mostra el pendent», not «Pendent ON».
- Commit messages: imperative English subject under 72 characters (`Add slope classes`), a body
  only when the why is not obvious.
- PR descriptions: what changes, how it was tested, what to look at. No marketing.
- Before finishing any text, reread it once looking only for the list above.
