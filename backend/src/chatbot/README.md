# Team Chat Assistant (rule-based NLP)

A **read-only** chat assistant for the rover team tool. It answers availability,
team-info and skill questions only. It never creates, edits, assigns or deletes
anything.

Supported skill questions (approved skills only, same as member profiles):

- "What are Rahim's skills?" / "What skills does Karim have?"
- "Does Rahim have Python skill?"
- "Who has Python skill?" / "Who knows ROS?"
- "Who has Python skill and is free now?" (skill + availability combined)
- Skills are detected from any phrasing ("I need someone who knows ROS",
  "Find me a Python person", "Who is free with Python skill at 4 pm?").

Other intents:

- "Who is free [from <sub-team>/<team>] [at <time>]?" — no time means now,
  no team means your whole visible team, with a named team/sub-team/skill
  the answer is narrowed to that scope.
- "Is <name> free?" / "When will <name> be free?"
- "What are <name>'s classes today/tomorrow?" — class times from their routine.
- "What are <name>'s free times tomorrow?" — free intervals for that day.
- "How much free time does <name> have this week?" / "List <name>'s weekly
  free time" — per-day free totals + week total.
- "What are <name>'s class times this week?" / "How many hours does <name>
  have class this week?" — per-day class list + total class time.
- "When can <sub-team> meet?" / "When is <sub-team> majority free?" /
  "When can A and B meet?" — single-group questions return all-free slots,
  falling back to the managers + majority rule (stated in the reply).
- "Who is working on <task name>?" — answers with the assignee; if nothing
  matches it says so and suggests visible task titles.

- **No LLMs, no AI APIs, no embeddings, no API keys.** Intent classification
  uses `node-nlp` (NLP.js, classic ML — Naive Bayes classifier).
- Time/date/count parsing is deterministic pattern code (`parser.ts`).
- Everything runs inside the existing Express server as `POST /api/chat`,
  behind the existing `authenticate` middleware.
- Database access is strictly read-only (`findMany` only).

## Setup

```bash
cd backend
npm install            # installs node-nlp
npm run train:bot      # generates intents.json + trains model.nlp
npm run test:bot       # unit tests: interval / availability logic
npm run test:bot:nlp   # 60+ sample sentences through the NLP, pass/fail summary
npm run dev            # start the server (model.nlp is loaded at startup)
```

If `model.nlp` is missing at startup (e.g. fresh deploy), the assistant
trains in-memory from the bundled templates, so the server still works —
`npm run train:bot` just makes startup faster. The production build copies
`model.nlp` + `intents.json` into `dist/chatbot/`.

Optional environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `CHATBOT_TZ` | `Asia/Dhaka` | App timezone |
| `CHATBOT_WORK_START` | `08:00` | Working window start |
| `CHATBOT_WORK_END` | `22:00` | Working window end |
| `CHATBOT_ENTITY_REFRESH_MS` | `300000` | How often sub-teams/members are reloaded |
| `CHATBOT_CONFIDENCE_THRESHOLD` | `0.6` | Below this, the assistant falls back |
| `CHATBOT_MIN_SLOT_MINUTES` | `60` | Default minimum meeting-slot length |
| `CHATBOT_MODEL_PATH` | *(auto)* | Override path to `model.nlp` |

## How it works

```
message -> normalize entities -> node-nlp intent + confidence
        -> deterministic parsing (time/date/count/duration)
        -> slot filling (if something required is missing, one question)
        -> handler reads ClassRoutine data -> short plain-text reply
```

- **Session/slot filling** is keyed by `sessionId = user.id` with a 5-minute
  TTL. Example: "Is free at 4 PM?" -> "Which member did you mean?" -> "Rahim"
  -> answered.
- **Free = working window − busy slots.** Busy data comes from
  `ClassRoutine` rows (the weekly class timetable). Meetings the member
  created are also busy. Meetings have no per-member attendee list (only
  `attendeeCount`) and tasks have no start/end times, so neither can be
  per-member busy data — see the comment in `busy-slots.ts`. To wire
  attendees later, extend `getBusySlots` only.
- **Permissions reuse the app's rules:** `ORG_OWNER` (team lead) sees
  everyone; managers/members see only their own team (`visibleUsersWhere`).
  Blocked users are excluded. Anything outside the viewer's scope gets a
  polite refusal. Replies never include contact info (no WhatsApp/emails).
- **Common meeting slots:** intersect free intervals across the named
  sub-teams (default range: today + tomorrow, default minimum 60 min —
  "for 30 minutes" is parsed). If nobody is free together, it falls back to
  "all managers + majority of members" and says which rule it used.

## Adding intents or aliases

**New intent:**
1. Add a template entry in `src/chatbot/templates.ts` (20+ varied sentences
   is the goal; use `{subteam}` / `{count}` / `{time}` / `{date}` slots).
2. Add the handler in `src/chatbot/handlers.ts` and a case in
   `src/chatbot/router.ts` (add a `REQUIRED` entry if the intent needs slots).
3. Run `npm run train:bot`, then `npm run test:bot:nlp`.

**New sub-team alias:** aliases are built automatically from the sub-team's
DB name (plus `"<name> team"`). Built-in shortcuts for known sub-teams
(`SW`, `mech`, `elec`, `comms`, …) live in `KNOWN_ALIASES` in
`src/chatbot/entities.ts`. Member names are loaded from the DB — no
retraining needed, just wait for the entity refresh (or restart).

**Retraining:** after any template change, run `npm run train:bot` and
restart the server.

## Files

| File | Purpose |
|---|---|
| `templates.ts` | Intent templates with slots |
| `generate-intents.ts` | Expands templates into `intents.json` |
| `train.ts` | Trains the node-nlp model → `model.nlp` |
| `nlp.ts` | Loads the model (or trains in-memory) + `classify()` |
| `entities.ts` | DB-driven sub-team/member loader, aliases, fuzzy matching |
| `parser.ts` | Deterministic time/date/range/count/duration parsing |
| `availability.ts` | Pure interval math (merge, subtract, intersect, ranking) |
| `busy-slots.ts` | `getBusySlots(memberId, rangeStart, rangeEnd)` DB adapter |
| `session.ts` | Slot-filling store, keyed by `user.id` |
| `handlers.ts` | Intent → reply (read-only) |
| `router.ts` | Message → intent → slots → handler |
| `__tests__/availability.test.ts` | Unit tests (`npm run test:bot`) |
| `test-nlp.ts` | 50-sentence NLP test script (`npm run test:bot:nlp`) |
