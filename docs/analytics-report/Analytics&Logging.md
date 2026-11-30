---
title: "Analytics&Logging"
subtitle: "Fitted: CS651 Web Systems, Project 2, Group 1"
author: "Marianna Belmares, Alexandra Gutierrez Aguilar, Brent Paterson, Nico Savaides"
---

> **Draft status.** Everything about the implementation (both summaries, all
> code and the limitations) is complete. Every passage that depends on the
> traffic data, the figures and the numbers in each "Interpret" section, is
> marked **[DATA]**. It gets filled from `report_assets/summary.json` once the
> GA4 property has collected real traffic. Delete this box before submitting.

**App:** Fitted, an AI stylist. It reads a person's outfit photos from
Google Photos and listens to a spoken style request (both handled by Gemini),
then a team of AI agents builds and critiques outfits from the catalog.
**Live URL:** https://fitted-254620344303.us-central1.run.app
**Data window:** [DATA start date] to [DATA end date], [DATA N] days.
Traffic came from friends, family and classmates whom we asked to try the app.

# section 1= Google Analytics

## Summary of the implementation

We send data to **one GA4 property** from two places, so we can see both what
users do in the browser and what our server does on their behalf.

**Client side (browser).** The React pages (`app.html`, the Fitting Room SPA,
and `login.html`) use Google's **react-ga4** package
(`frontend/src/services/analytics.js`). It does three things:

* `initAnalytics()` runs once when the page starts (`main-app.jsx`, `main-login.jsx`).
* Because the SPA uses `HashRouter`, changing routes never reloads the page, so
  GA4 can't see it on its own. A small `RouteTracker` component in `App.jsx`
  therefore sends a `pageview` on every route change, e.g. `/app.html#/fitting-room`.
* User actions are sent as events in GA4's `{category, action, label}` form. These include:
  * `Signed In`
  * `Imported Google Photos`
  * `Called Gemini API` (with labels such as *Generate Looks* and *Voice Request*)
  * `Saved Look`
  * `Favorited Product`
  * `Ran Find Similar`
  * `Opened Store Link`

The plain HTML pages (Home, About, Contact, Inspiration, Architecture) are not
React, so they load Google's **gtag.js** snippet in their `<head>` and send the
same property `page_view`s plus page events: `contact_form_submitted`,
`save_to_closet` and `remove_from_closet`.

```js
// frontend/src/services/analytics.js (client side)
import ReactGA from "react-ga4";
export function initAnalytics() {
  if (!MEASUREMENT_ID || initialized) return;
  ReactGA.initialize(MEASUREMENT_ID);
  initialized = true;
}
export function trackEvent({ category, action, label }) {
  if (!initialized) return;
  ReactGA.event({ category, action, label });
}
// App.jsx: one pageview per SPA route change
function RouteTracker() {
  const location = useLocation();
  useEffect(() => { trackPageview(`/app.html#${location.pathname}`); }, [location.pathname]);
  return null;
}
```

**Server side (Node/Express).** GA4's SDKs only run in browsers, so the
backend uses the **GA4 Measurement Protocol**: a plain HTTPS POST sent with
axios (`backend/services/analyticsService.js`). Every external API call the
server makes is sent as an event:

* `gemini_api_call`: photo analysis, voice parsing and each agent's call. Parameters: `label` (which call), `duration_ms`, and `status` (success or error).
* `external_api_call`: SerpApi Google Shopping (Find Similar Styles), Vertex AI image embeddings (StyleScout) and Vertex AI virtual try-on. These are recorded through one helper, `services/apiCallTracking.js`.

```js
// backend/services/analyticsService.js (server side)
await axios.post(
  `https://www.google-analytics.com/mp/collect?measurement_id=${MEASUREMENT_ID}&api_secret=${API_SECRET}`,
  { client_id: clientId, events: [{ name: eventName, params }] }
);
// backend/services/geminiService.js: after every Gemini call
trackServerEvent("gemini_api_call", { label, duration_ms: durationMs, status: "success" }, uid);
```

Signed-in requests use the user's Google account id as the Measurement
Protocol `client_id`, so server events are tied to a person. Calls that aren't
tied to a user use `"server"`. Neither the analytics nor the logging code ever
throws into the request it describes: if GA4 is unreachable, the user's request
still succeeds.

**Why both.** The client sees intent and behavior (pages, clicks, how far users
get), but ad blockers and closed tabs can lose its events. The server sees every
API call reliably, with timing and errors, but it cannot see browsing. Our three
metrics use both.

**Metrics chosen.** We picked three metrics that answer the questions that
matter most for an early product like Fitted:

1. **Daily active users and sessions:** is anyone coming, and do they come back?
2. **Feature funnel:** how many visitors reach the core value: sign in, bring in photos, get AI looks, and save something?
3. **Gemini and external API calls per day, with latency:** what the AI actually costs and how fast it responds to users.

## 1.1.a: metric 1- provide a graphs/plots/visualizations

![Figure 1. Daily active users and sessions](report_assets/metric1_users_sessions.png)

*Figure 1.* Daily active users (count of distinct users with at least one
engaged session) and sessions (count) per day, in UTC, from the GA4 Data API
metrics `activeUsers` and `sessions`. Both series start at 0.

| Measure (window total or mean) | Value |
|---|---|
| Mean active users per day (users/day) | [DATA mean_users_per_day] |
| Peak day (users) | [DATA peak_day] ([DATA peak_users]) |
| Total sessions | [DATA total_sessions] |
| Mean session duration (s) | [DATA mean_session_duration_s] |
| Pages per session | [DATA pages_per_session] |
| Users by device (desktop / mobile / tablet) | [DATA devices] |

## 1.1.b: Interpret the metric 1's trends

**[DATA]** Write 2–3 paragraphs once the numbers are in, covering:

* **Shape.** Spikes on the days we sent invitations versus a steady baseline,
  and whether users decline once the first wave of invitations has passed.
* **Sessions per user.** A ratio above 1 means people come back on the same day
  (for example to retry LookBuilder). A ratio near 1 means one-time curiosity.
* **Session length and pages per session.** Several minutes and several pages
  means people actually used the Fitting Room. Short sessions mean they only
  looked at the landing page.
* **Device mix.** If mobile is large, the Fitting Room's mobile layout and voice
  recording on phones matter more than we assumed.
* **What it means for Fitted.** Interest depends on outreach, not on discovery
  (there is no organic search traffic yet), and what a return visit is worth.

## 1.1.c: limitations of metric 1

* **Small, non-random sample.** Every user is someone we invited (friends,
  family, classmates). They are more motivated and more forgiving than real
  shoppers, and the daily counts are small (single or low double digits). One
  person's visit moves the line a lot, so day-to-day changes are mostly noise,
  not trends. We report counts, not percentage growth, for that reason.
* **Under-counting.** Client-side GA4 is blocked by ad and tracker blockers and
  by users who decline cookies, and GA4 applies thresholds to small numbers.
  The true number of users is probably higher than shown.
* **"User" means a browser, not a person.** Someone who visits on a laptop and
  then a phone counts as two users. Our own team's testing traffic is mixed in
  unless filtered out (we did not set up an internal-traffic filter from the
  start).
* **Short window.** [DATA N] days is too short to measure retention (for example,
  whether users come back a week later) or weekly patterns.
* **Time zone.** Days are in UTC, so a Pacific-time evening visit counts toward
  the next day.

## 1.2.a: metric 2- provide a graphs/plots/visualizations

![Figure 2. Users reaching each step of the Fitted journey](report_assets/metric2_feature_funnel.png)

*Figure 2.* Unique users (GA4 `totalUsers`) who triggered each event in the
window. The percentage is relative to all users who viewed a page. Events:

* `page_view`
* `Signed In`
* `Imported Google Photos`
* `Called Gemini API` (any AI feature)
* `Saved Look`
* `Favorited Product`

| Step → next step | Conversion |
|---|---|
| Visited → Signed in | [DATA] |
| Signed in → Imported Google Photos | [DATA] |
| Imported Google Photos → Used a Gemini feature | [DATA] |
| Used a Gemini feature → Saved a look | [DATA] |

## 1.2.b: nterpret the metric 2's trends

**[DATA]** Discuss:

* **The biggest drop-off.** We expect it at sign-in: Google sign-in plus the
  Photos permission screen is the biggest ask in the app.
* **The share of signed-in users who reach an AI result.** This is Fitted's core value.
* **Saving as a signal.** A saved look or item means the AI output was good
  enough to keep, which makes it our best quality signal.
* **Product decisions the funnel suggests.** For example:
  * let visitors try LookBuilder with sample photos before signing in
  * explain the Photos permission screen before it appears
  * promote "Find Similar" on My Looks

## 1.2.c: limitations of metric 2

* **Not a strict sequence.** Users can skip steps. For example, they can upload
  a photo from their computer instead of importing from Google Photos, or save
  items without generating looks. So a later step can have more users than an
  earlier one, and the step-to-step rates are not true conversion rates. A
  proper funnel needs GA4's Funnel exploration with a fixed order, or a session-
  level analysis.
* **Events depend on the browser.** Steps are recorded only if the browser
  sends the event. A user who closes the tab while LookBuilder is still running
  is never counted as reaching it. Ad blockers remove some users from the whole
  funnel.
* **Different identities.** A visitor is counted by a browser id before sign-in
  and may be matched to their account afterwards, so the same person can be
  counted twice at different steps.
* **Very small numbers.** With [DATA] users at the top, one user is several
  percentage points. The rates are indicative only, and we did not compute
  confidence intervals because the sample is too small for them to be useful.
* **No result-quality measure.** The funnel shows that someone saved a look,
  not whether they liked the others or would buy the items.

## 1.3.a: metric 3- provide a graphs/plots/visualizations

![Figure 3. Server-side API calls per day and latency per call type](report_assets/metric3_api_calls.png)

*Figure 3a.* Server-side events per day (count) from the Measurement Protocol:
`gemini_api_call` (Gemini) and `external_api_call` (SerpApi Shopping, Vertex AI),
stacked. *Figure 3b.* Response time in seconds per call type, from the
`durationMs` field of each Cloud Logging entry. Each box shows the median and
the middle 50% of calls; the whiskers extend to 1.5 times that range.

| Call type | Calls (n) | Median (s) | 90th percentile (s) | Error rate |
|---|---|---|---|---|
| [DATA rows from summary.json → metric3_api_calls.latency_s / error_rate] | | | | |

Totals for the window: [DATA] Gemini calls and [DATA] other API calls.

## 1.3.b: nterpret the metric 3's trends

**[DATA]** Discuss:

* **Calls per active user per day.** Compare Figures 1 and 3a. One LookBuilder
  run makes about 10–20 Gemini calls (StyleAnalyst, the Planner's tool rounds,
  LookBuilder plus 3 critics per round, and Presenter), so this ratio drives cost.
* **Which calls are slowest, from Figure 3b.** Agent calls that take long to
  think, and the size of photos and audio, add up into the total wait. That is
  why we stream each agent step to the user live.
* **Error rates and their causes.** In our test window we saw two kinds:
  * Gemini 503 "high demand", which we now retry automatically
  * 429 free-tier daily limits (20 requests per day per model)
* **What it means for Fitted.** Cost and rate limits are our real scaling
  constraint. Possible responses:
  * cache Style DNA between runs
  * merge the three critics into one call when we're under load
  * move to a paid tier before a public launch

## 1.3.c: limitations of metric 3

* **Two sources, measured differently.** Counts come from GA4 and latency comes
  from Cloud Logging. If either drops an event (for example a GA4 request that
  times out), the two won't match exactly.
* **What the latency includes.** `durationMs` is measured inside our server
  around the SDK call. It includes network time to Google and SDK retries, but
  not time spent in Cloud Run start-up or on the way back to the browser, so the
  user's real wait is longer.
* **Few samples per call type.** Some call types happen only a few times, so
  their median and 90th percentile are unstable.
* **Thrown-away test traffic.** Many calls came from our own development and
  testing, including runs that failed because of the free-tier quota. The error
  rate therefore overstates what a normal user experiences.
* **Calls are not cost.** Gemini bills by tokens, not calls. A call with a large
  photo costs far more than a short text call, and these charts don't show token counts.
* **The billing interruption.** Our education billing account ran out of
  credits on [DATA date] and closed, which took the deployment offline. The days
  with no data in Figure 3a (and Figure 1) during that time are an outage, not
  a lack of interest.

# section 2= Google Logging

## Summary of the implementation

Every call to an external API is written to **Google Cloud Logging**, in a
single log named `fitted-api-requests` (`backend/services/loggingService.js`,
using `@google-cloud/logging`). The APIs covered are:

* **Social network:** Google Photos Picker
* **Google Gemini:** photo analysis, voice parsing and every agent
* **Vertex AI:** image embeddings and virtual try-on
* **SerpApi:** Google Shopping

Each entry is structured JSON with these fields:

* `source`: `frontend` or `backend`
* `api`
* `event`
* `detail`: duration, status and the inputs that matter
* `error`, when there is one
* `loggedAt`

Its severity is `INFO`, or `ERROR` when the call failed. Cloud Run uses its
service account for permission, so no key is needed. GA4 answers *how often and
by whom*; logging answers *what exactly happened on this one request*.

## 2.1: frontend implementaton

The Cloud Logging SDK only runs in Node, not in the browser. The React app
therefore sends its log events to a small relay route on our backend, which
writes them into the **same log**, tagged `source: "frontend"`.

```js
// frontend/src/services/logger.js: fire-and-forget, never breaks the UI
function send(event, detail, error) {
  fetch(`${API_BASE}/api/logs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ event, detail, error }),
  }).catch(() => {});
}
export function logEvent(event, detail = {}) { send(event, detail, null); }
export function logError(event, error, detail = {}) { send(event, detail, error?.message || String(error)); }

// backend/routes/logs.js: the relay
router.post("/", async (req, res) => {
  const { event, detail, error } = req.body || {};
  if (!event) return res.status(400).json({ error: "event is required" });
  await logApiCall({ source: "frontend", api: "frontend", event, detail, error });
  res.status(204).end();
});
```

Frontend events include:

* `sign_in_succeeded` and `sign_in_failed` (from `useGoogleAuth.js`)
* `google_script_missing`, when Google's sign-in script is blocked
* `looks_generated`, `style_scout_run`, and failures such as `looks_generate_failed`, `try_on_failed` and `look_save_failed`

The relay is open to signed-out visitors on purpose, so problems that happen
*before* sign-in are also recorded.

**Results.** **[DATA]** Insert a screenshot of Logs Explorer with the query below.

```
logName="projects/fitted-project2/logs/fitted-api-requests"
jsonPayload.source="frontend"
```

Include a sample entry from `report_assets/log_samples.json`, and discuss:

* which events appear most often
* any `ERROR` entries and their cause. For example, we saw `sign_in_failed` and
  `google_script_missing` while the sign-in button bug was live (fixed on
  29 Nov). Those entries are how a browser-only problem that never reached our
  backend became visible to us.

## 2.2: backend implementaton

```js
// backend/services/loggingService.js
const logging = new Logging({ projectId: process.env.GCP_PROJECT_ID });
const log = logging.log("fitted-api-requests");
export async function logApiCall({ source = "backend", api, event, detail = {}, error = null }) {
  try {
    const metadata = { resource: { type: "global" }, severity: error ? "ERROR" : "INFO" };
    const entry = log.entry(metadata, { source, api, event, detail, error: error || undefined,
                                        loggedAt: new Date().toISOString() });
    await log.write(entry);
  } catch (err) {
    console.error(`[logging] failed to write Cloud Logging entry: ${err.message}`);
  }
}

// backend/services/apiCallTracking.js: wraps every other external API call
export async function trackApiCall({ api, event, uid = "server", detail = {} }, makeCall) {
  const startedAt = Date.now();
  try {
    const result = await makeCall();
    logApiCall({ source: "backend", api, event,
                 detail: { ...detail, durationMs: Date.now() - startedAt, status: "success" } });
    return result;
  } catch (err) {
    logApiCall({ source: "backend", api, event,
                 detail: { ...detail, durationMs: Date.now() - startedAt, status: "error" },
                 error: err.message });
    throw err;
  }
}
```

Where it's called:

* **Gemini:** `geminiService.generateStructured()` logs every Gemini call with
  its `label`, for example `PhotoAnalysis`, `VoiceParsing`, `StyleAnalyst`,
  `LookBuilder`, `ColorCritic` or `Presenter`.
* **Google Photos Picker:** `googlePhotosService.js` logs each step: create
  session, poll, list media and download.
* **Other APIs:** `trackApiCall` wraps SerpApi Shopping and Vertex AI.

**Results.** **[DATA]** Insert screenshots of Logs Explorer:

* filtered to `jsonPayload.source="backend"`
* opened on one LookBuilder run, where you can see StyleAnalyst → Planner →
  LookBuilder → three critics, all within a few seconds, which shows the
  parallel critic panel
* filtered to `severity=ERROR`

Discuss:

* the share of entries by API (Figure 4)
* typical durations
* the errors: Gemini 503 "high demand", 429 quota and billing 403s, and what
  each told us and what we changed

![Figure 4. Cloud Logging entries by source / API](report_assets/logging_by_source.png)

*Figure 4.* Count of log entries in `fitted-api-requests` during the window,
grouped by `source / api`. Total: [DATA] entries; [DATA] at `ERROR` severity.

## How to regenerate the figures

```bash
pip3 install google-analytics-data google-cloud-logging matplotlib
gcloud auth application-default login \
  --scopes=https://www.googleapis.com/auth/analytics.readonly,https://www.googleapis.com/auth/cloud-platform
python3 scripts/analytics_report.py --property <GA4 property id> --project fitted-project2 --days 14 \
  --out docs/analytics-report/report_assets
```
