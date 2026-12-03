# Agent Architecture

Fitted uses **16 agents in three teams**, plus **3 single-call helpers** that turn your voice, typed text and photos into data the agents can use. 7 agents are powered by Gemini (gemini-3.8-flash), 4 are plain code, and 5 retrieve real products.

- Live diagram with hover details: [architecture.html](https://fitted-254620344303.us-central1.run.app/architecture.html)
- Full guide (PDF, 15 pages): [Fitted Agent Architecture Guide](https://github.com/marimbel/fitted/blob/main/docs/Fitted%20Agent%20Architecture%20Guide.pdf)
- Code: [`backend/agents/`](https://github.com/marimbel/fitted/tree/main/backend/agents) (live Express version) and [`adk/fitted_stylist/agent.js`](https://github.com/marimbel/fitted/blob/main/adk/fitted_stylist/agent.js) (Google ADK version)

![Fitted agent architecture](images/agent-architecture.png)

*Inputs are read by three helpers. The Orchestrator's 11 agents plan, draft, check and critique, up to 3 rounds, and the code Judge always has the final word. 5 retrieval agents then find real products, ranking only what the stores returned. Dashed boxes are tools and outside services, not agents.*

## The rule behind every agent

| Rule | What it means in the code |
|---|---|
| The model judges taste; code decides facts | Budget totals, real product ids, complete outfits and the avoid list are checked by plain code (`lookRules.js`). Gemini judges color, occasion and style. |
| The model picks tools; code runs them | The Planner asks for `searchCatalog` / `splitBudget` / `recallMemory`; `tools.js` runs them. |
| Retrieve, then reason | Shopping agents search Google Shopping first; Gemini only ranks what came back, so every name, price and link is real. |
| Optional steps fail safely | Memory, the Planner and the Presenter can fail without breaking a run. |
| Every step is visible | Each step is timed, streamed to the browser ("Agents at work"), saved to Firestore and logged to Cloud Logging and GA4. |

## Helpers: understanding your request

Single Gemini calls that turn what you say, type or upload into data the agents can use. They are helpers, not agents: one prompt, one answer.

| # | Name | Type | What it does | In → out | Code |
|---|---|---|---|---|---|
| H1 | **VoiceParsing** | Gemini · audio | Gemini listens to the audio clip directly (no separate speech-to-text service), writes the transcript, and pulls out the occasion, budget, must-haves, things to avoid, formality (1–5) and weather. | Audio clip (webm / mp4) → transcript + structured style request | `services/geminiService.js · parseVoiceRequest` |
| H2 | **TextRequestParsing** | Gemini · text | Turns a typed request (Add more Styles) into the same structured style request, so the agents never need to know whether you spoke or typed. | Typed text → structured style request | `services/geminiService.js · parseTextRequest` |
| H3 | **PhotoAnalysis** | Gemini · vision | Describes each Google Photos import: what you're wearing, colors, silhouettes and style words. StyleAnalyst builds your Style DNA from these. | Photo → photo analysis | `services/geminiService.js · analyzeOutfitPhoto` |

## The LookBuilder pipeline

Eleven agents, coordinated by the Orchestrator, turn your photos and request into three finished, rule-checked looks. Up to three build-and-critique rounds.

| # | Name | Type | What it does | In → out | Code |
|---|---|---|---|---|---|
| 1 | **Memory · recall** | Code | Reads your last Style DNA and the lessons from earlier runs (which rules failed, how often), so each visit starts smarter than the last. If Firestore is unavailable the run continues with empty memory. | users/{uid}/agentMemory/profile → lessons, last Style DNA | `agents/memory.js` |
| 2 | **StyleAnalyst** | Gemini | Reads your photo analyses, your request and your memory, and writes one Style DNA profile: palette, silhouettes, style words, fit notes. It refines the remembered profile instead of starting over. | Photo analyses + request + memory → Style DNA | `agents/orchestrator.js` |
| 3 | **Planner** | Gemini + tools | Decides how to approach the request and asks for tool calls: searchCatalog (narrow the catalog), splitBudget (a price cap per category) and recallMemory. Plain code runs the tools; the model never touches the data. | Style DNA + request → plan, shortlist, price caps | `agents/orchestrator.js · agents/tools.js` |
| 4 | **LookBuilder** | Gemini | Puts together three wearable looks using only real product ids from the Planner's shortlist, applying past lessons and fixing every issue the critics raised last round. | Shortlist + plan + lessons + last critique → 3 looks | `agents/orchestrator.js` |
| 5 | **Rule check** | Code | No model involved: budget total, real product ids, a complete outfit, nothing from your avoid list, no duplicate looks. Facts like these are never left to an AI. | 3 looks → pass / fail per rule | `agents/lookRules.js` |
| 6 | **ColorCritic** | Gemini | Reviews each look's colors: do they work together, and do they suit your Style DNA palette? Names concrete fixes. Runs at the same time as the other two critics. | Looks + rule results → color verdict + fixes | `agents/orchestrator.js` |
| 7 | **OccasionCritic** | Gemini | Checks that each look fits the occasion, the formality level and the weather you asked for. | Looks + request → occasion verdict + fixes | `agents/orchestrator.js` |
| 8 | **StyleFitCritic** | Gemini | Compares each look with your photos and Style DNA: would you actually wear it? | Looks + Style DNA → style-fit verdict + fixes | `agents/orchestrator.js` |
| 9 | **Judge** | Code | Merges the three critics' verdicts with the rule check. A look passes only if every critic agrees and every hard rule passed; otherwise the looks go back to LookBuilder (at most 3 rounds). | 3 verdicts + rule results → pass, or revise with a merged critique | `agents/orchestrator.js` |
| 10 | **Presenter** | Gemini | Explains why each finished look suits you and how to wear it. | Final looks → stylist notes | `agents/orchestrator.js` |
| 11 | **Memory · save** | Code | Counts which rules failed this run, turns them into short lessons, and saves them with your Style DNA for the next run. | Critique → users/{uid}/agentMemory/profile | `agents/memory.js` |

## Real products

Five agents that search real stores or the catalog. They retrieve first, then let Gemini rank only what came back, so every name, price and link is real.

| # | Name | Type | What it does | In → out | Code |
|---|---|---|---|---|---|
| 12 | **Shop the Look** | Code + Gemini | Writes one Google Shopping search per piece of a look, runs them in parallel, keeps items within the budget, and has a Gemini Ranker score each match 1–10. Runs automatically under every look. | One look → real products per piece + cheapest total | `agents/shopTheLook.js` |
| 13 | **Find Similar Styles** | Gemini + code | StyleReader (Gemini vision) describes each liked item, code plans a few searches, Google Shopping returns candidates and a Gemini Ranker keeps the closest matches with a reason. | Hearted items → ranked real products | `agents/similarStyles.js` |
| 14 | **StyleScout** | Vertex AI + Gemini | Vertex AI multimodal embeddings rank the catalog by visual similarity to a reference photo (pure math), then Gemini picks the matches that suit you and explains why. | Reference photo → curated catalog matches | `agents/styleScout.js` |
| 15 | **ShopCurator** | Code + Gemini | Builds a shopper profile from My Closet, LookBuilder answers and past requests, filters the Shopify catalog, and has Gemini score the candidates. Code keeps at most 8 with a score of 5 or more. | Profile + catalog → up to 8 picks with reasons | `agents/shopCurator.js` |
| 16 | **ShopScout** | Gemini + Google Shopping | Search for items runs your words on Google Shopping. Suggested for you has Gemini write up to 6 searches from your profile, picks 2 at random (so Shuffle gives new ideas), runs them and merges the results. | Your words or profile → real products with reasons | `agents/shopScout.js` |

## How one LookBuilder run flows

1. **Memory · recall** loads the last Style DNA and lessons from `users/{uid}/agentMemory/profile`.
2. **StyleAnalyst** builds the Style DNA from photo analyses + the style request + memory.
3. **Planner** chooses a strategy and calls tools; code returns a shortlist and price caps.
4. **Loop, up to 3 rounds:** LookBuilder drafts 3 looks → Rule check (code) → ColorCritic, OccasionCritic and StyleFitCritic in parallel → **Judge** (code). Pass only if all critics agree and every rule passed; otherwise the merged issues go back to LookBuilder.
5. **Presenter** writes a stylist note per look; **Memory · save** stores lessons; the run is saved to `users/{uid}/lookSets`.
6. **Shop the Look** runs automatically under each look and finds real products for every piece.

Endpoint: `POST /api/looks/generate-stream` streams every step to the browser as server-sent events.

## Voice requests

- **Is the audio saved in Firestore?** No. The clip goes to Gemini once and is discarded. Only the text result is saved, and only when signed in: `users/{uid}/styleRequests/{id}` = `{rawTranscript, occasion, budget, mustHaves, avoid, formality, weather, parsedAt}`. Guests: nothing is saved.
- **Which part turns speech into text?** The **VoiceParsing** helper: one Gemini call (`parseVoiceRequest()` in `services/geminiService.js`). There is no separate speech-to-text service; Gemini hears the audio and returns the transcript and structured fields in one answer.
- **What is sent?** The audio as `inlineData`, plus this prompt, with a JSON schema (`styleRequestSchema`) that fixes the answer's shape:

> Listen to this voice recording of someone describing what they want to wear. Transcribe it, then extract: the occasion, a budget in USD (0 if not mentioned), a list of things they specifically want (mustHaves), a list of things to avoid, how formal the outfit should be on a 1-5 scale, and the weather/season they mentioned (empty string if not mentioned).

Routes: `POST /api/audio/parse` (signed in, result saved) and `POST /api/audio/parse-guest` (not signed in, nothing saved, 5 per IP per day).

## Endpoints and daily limits

| Endpoint | Agent(s) | Sign-in | Daily limit |
|---|---|---|---|
| `POST /api/looks/generate-stream` | LookBuilder pipeline (SSE) | required | app quota |
| `POST /api/looks/shop` | Shop the Look | required | 18 |
| `POST /api/similar-styles` | Find Similar Styles | required | 3 |
| `POST /api/style-search` | StyleScout | required | app quota |
| `POST /api/shop/picks` | ShopCurator | required | 20 |
| `POST /api/shop/search` | ShopScout (search) | optional | 30 signed in · 8 guest |
| `POST /api/shop/discover` | ShopScout (suggestions) | required | 12 |
| `POST /api/audio/parse · /parse-guest` | VoiceParsing helper | either | guest 5 |
| `POST /api/try-on/guest` | Vertex AI try-on (not an agent), sample models | guest | 3 per IP |

Every Gemini call goes through one gateway, `generateStructured()` in `services/geminiService.js`: prompt + JSON schema, retries on overload, a Cloud Logging entry (log `fitted-api-requests`) and a GA4 event with the agent's label.

## One design, two implementations

| Concept | Google ADK (`adk/fitted_stylist/agent.js`) | Express (`backend/agents/orchestrator.js`) |
|---|---|---|
| Pipeline | SequentialAgent FittedStylist | runOrchestrator() |
| Revise loop | LoopAgent, maxIterations 3 | for loop, MAX_ITERATIONS = 3 |
| Critics | ParallelAgent CriticPanel | Promise.all(SPECIALISTS) |
| Rule check | beforeAgentCallback checkHardRules | checkLookRules() before the panel |
| Judge | custom BaseAgent, escalate | judgeCritiques() + applyRuleOverride() |
| Tools | FunctionTool | JSON tool calls run by tools.js |
| Runs in | ADK Dev UI / adk deploy cloud_run | the live Fitted app on Cloud Run |

Both share `lookRules.js` and the catalog, so they enforce identical rules. Tests: 71 backend tests (`npm test` in `backend/`) and 3 ADK runner tests.
