---
type: decision
title: Organiza AI item suggestions
status: active
date: 2026-11-25
updated: 2026-11-25
enforced_by:
  - firestore.rules
  - e2e/rules/ai-suggestions.rules.test.ts
  - ai-worker/test/worker.test.ts
  - ai-worker/test/suggestion.test.ts
  - src/app/core/utils/ai-suggestion.utils.spec.ts
  - src/app/core/services/ai-suggestion.service.spec.ts
  - src/app/shared/components/ai-suggestion-card/ai-suggestion-card.component.spec.ts
related: [push-notifications.md, household-claims.md, firebase-and-auth.md, events-and-invites.md]
---

# Organiza AI item suggestions

Organizers say how many people they expect ("Quantas pessoas você espera?", `expectedGuests`,
optional, 1 to 999). Once 70% of that number confirmed (people, pets aside, approved only when
the event asks for approval), the card "O que pode faltar?" shows to the owner and the
collaborators, on the event page and in the editor's "Itens" step, until the event is over
(`hasEventEnded`: past `endDate`, or past the end of its day without one). While it runs it
still shows: the menu then covers only the days left. Once over, a card that has a suggestion
(`aiSuggestionKey`) keeps showing it to read, without "Sugerir itens" or the count left; with
none, no card. It
shows a **menu** first ("Cardápio sugerido"), then what may be missing, each complete (name,
quantity, unit, why) with "Adicionar"; an item already on the list reads "Na lista".

## The menu

- The request carries how many days are left to plan (`days`, `aiMenuWindow`: from the event's
  first day, or from today once it runs, to its last day, both ends counted; a week at most,
  `AI_MENU_MAX_DAYS` / `MAX_MENU_DAYS`). On the 25th of a 23-to-27 event: 3 days, from the 25th. One day → the party's menu, no
  day titles; several → one block per day, "Dia 2 · dom., 24/12".
- The event's category leads: the prompt names the typical dishes and per-person amounts of the
  common ones (Natal, churrasco with 400 to 500 g of raw meat per adult, festa junina,
  aniversário) and leaves out what does not fit; the category is also in the cache key.
- The prompt builds dishes from what is already on the list ("Usa da lista: Feijão preto,
  Arroz"); with an empty list, simple well-known recipes anyway. Their missing ingredients come
  in "items", reason "Para: <prato>", with "Adicionar" like any other (up to 15 items).
- `uses` keeps only names that really are on the list (as written there); the cache key adds the
  days (`acampamento_10p_vazio_5d`) so a week never reuses a one-day answer; one-day keys are
  unchanged. Answers cached before the menu read as an empty menu.

With no number yet (left empty, or an event from before the field), the owner sees the same card
asking "Quantas pessoas você espera?" once at least 1 person confirmed. It saves the very same
`expectedGuests` the editor's first step shows (the editor re-reads the event, and the card in the
editor also fills that field), so either place changes it for both. Only the owner: the rules and
the editor let only the owner change the event's fields; collaborators see the card once the number
exists.

## Cost zero, no Blaze, no queue

- `ai-worker/` is a stateless Cloudflare Worker (free plan): `POST /suggest`. No KV, queue or
  cron. It checks the Firebase ID token itself (RS256 against Google's `securetoken` JWKS, with
  WebCrypto) and asks **Gemini** (each model in `GEMINI_MODELS`), then **Groq** (`GROQ_MODELS`)
  in the same request: any 429, 5xx, timeout or answer that does not parse moves to the next.
  All failing → 503 `busy` → "Nossos assistentes estão ocupados no momento, tente novamente
  mais tarde."
- The answer is checked before use: only the item form's units, whole quantities 1 to 999,
  no markup, nothing already on the list, at most 10 items.

## Tracking a failure

- Every way a request ends has a code, in the reply's `error` and in one log line
  (`{"suggest":"read-failed","status":503,"uid":"…","eventId":"…","detail":"read ai_cache/…: HTTP 403"}`,
  read with `npx wrangler tail organizaai-ai`): `ok`, `cached`, `test`, `origin-refused`,
  `no-account`, `bad-input`, `event-missing`, `read-failed`, `not-organizer`, `event-limit`,
  `hour-limit`, `busy` (every model failed, with `tried`: each model and why), `limit`, `retry`.
- The app says what it can in words and logs the rest in the browser console
  (`[Organiza AI] 503 busy {…}`); "ocupado" is only `busy` or no reply at all.
- Testing on localhost: a super admin (a verified e-mail, the same two as `isSuperAdmin`) asks
  with no limit, no cache and nothing counted (`test`); anyone else keeps the limits.

## Limits: 3 per event, 5 per person per hour

- `events/{id}.aiSuggestionsUsed` (+1 per new suggestion, never back) and
  `ai_usage/{uid}` (`count` from `windowStart`; a new hour starts at 1). `firestore.rules`
  enforces both with `request.time`.
- **The Worker writes them, with the organizer's own token** (Firestore REST `commit`), in one
  atomic commit with the cache entry, and only after a good answer. Why not the app: a client
  that counts after success could call the Worker and never count, spending the providers' free
  quota. The rules still decide (they see the organizer's token), so nothing bypasses them.
  The commit's `currentDocument` preconditions make two taps at once count once: the other fails.
- The Worker also refuses early (403 not an organizer, 429 `event-limit` / `hour-limit`) before
  asking any provider. A failure is never counted.
- The card always says what is left ("Restam 2 de 3 sugestões para este evento.").

## Cache (`ai_cache/{key}`)

- Key: category, people rounded up to 5 and the list's names (`churrasco_20p_d99ebc22`);
  `suggestionKey` exists twice (`ai-worker/src/suggestion.ts`, `core/utils/ai-suggestion.utils.ts`)
  and both test files pin the same cases.
- The app reads the cache first: a hit shows at once, costs nothing and is kept on the event
  (`aiSuggestionKey`, any organizer may point it at an existing cache entry). The Worker writes
  new entries; an entry is created only in the commit that spends a suggestion, never changed.
- Shared between accounts, so the app checks entries again on read (`toAiSuggestion`) and
  Angular escapes the text.

## In the app

- `AiSuggestionService` (root, signals) runs in the background: the button returns at once,
  the card shows a quiet "Pensando nas sugestões…", and the app shell toasts when it ends,
  wherever the person is.
- `runtime-config.js` → `ai.url`, written by the CD step "Deploy AI Relay". Without it the card
  never shows.

## Deploy and secrets

- GitHub secrets: `GEMINI_API_KEY` (the app's own AI Studio project) and `GROQ_API_KEY`;
  `CLOUDFLARE_WORKER_TOKEN` is the push relay's. One provider key is enough; with none the step
  skips. The PR reviews use another project's key, `GEMINI_PR_REVIEWS_API_KEY`, so the app and
  the reviews never share a quota.
- Models: named versions, light ones first (Gemini 3.5 and 3.1 Flash-Lite, 3.6 Flash, 2.5
  Flash-Lite, 3.8 Flash; then Groq's gpt-oss 20b and 120b and Qwen 3.8). Each has its own free
  daily quota, so a longer list means more answers a day. Both lists live in
  `ai-worker/wrangler.toml`; check console.groq.com/docs/deprecations and the AI Studio models
  page when a model retires.
- Why not the `-latest` aliases (2026-11): `gemini-flash-latest` moved to a model that thinks by
  default, the thinking used up the 2048-token cap and every answer came back cut, while Groq
  had shut down both Llama 3 models (2026-08-16): every request said "busy". Now each request
  asks for the least thinking the model takes (`thinkingConfig.thinkingLevel`, Groq's
  `reasoning_effort`), retried without it on a 400, with an 8192-token cap; the reply is read from
  the first `{` to the last `}`; and the log names why each model failed.
- One free account per provider: never several accounts or keys to add up free quotas (against
  the providers' terms).
