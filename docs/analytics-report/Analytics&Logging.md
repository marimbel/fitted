---
title: "Analytics&Logging"
subtitle: "Fitted: CS651 Web Systems, Project 2, Group 1"
author: "Marianna Belmares, Alexandra Gutierrez Aguilar, Brent Paterson, Nico Savaides"
---

**App:** Fitted, an AI stylist. It reads a person's outfit photos from
Google Photos and listens to a spoken style request (both handled by Gemini),
then a team of AI agents builds and critiques outfits from the catalog.
**Live URL:** https://fitted-254620344303.us-central1.run.app
**Data windows.**

* **Google Analytics:** the GA4 report range Nov 3 – Nov 30, 2026 (28 days). GA4 recorded its first
  visit on Nov 28, so in practice the data covers Nov 28–30.
* **Cloud Logging:** every entry in the `fitted-api-requests` log from its first entry,
  Nov 29 at 7:32 pm, to Dec 1 at 8:43 am (Pacific), 700 entries in about 37 hours.

Traffic came from friends, family and classmates whom we asked to try the app.

**How the numbers were collected.** The Cloud Logging numbers and Figures 3–5 come from
`scripts/analytics_report.py`, which reads every log entry through the Cloud Logging API.
The same script can also read GA4 through the GA4 Data API, but Google blocked that sign-in
for our university account ("This app is blocked"). The GA4 numbers were therefore read from
the GA4 web reports (Reports snapshot, Events, Tech overview), and Figures 1 and 2 were drawn
from those numbers.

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

![Figure 1. Page views by page, and users by device and operating system](report_assets/metric1_users_sessions.png)

*Figure 1a.* Page views (count) per page, with the number of active users who
viewed each page shown under its name. *Figure 1b.* Active users (count) by
device category (green) and by operating system (brown). Source: GA4 Reports
snapshot and Tech overview, Nov 3 – Nov 30, 2026.

| Measure (Nov 3 – Nov 30, 2026) | Value |
|---|---|
| Active users | 24 (all 24 were new users) |
| Daily active users | 0 every day before Nov 28; 17 users by Nov 29; 24 by Nov 30 |
| Sessions from the top source, (direct) / (none) | 41 |
| Average engagement time per active user | 6 min 29 s |
| Events / page views | 1,542 events, 670 page views (27.9 views per user) |
| Users by device (desktop / mobile / tablet) | 15 / 9 / 0 |
| Users by operating system | Macintosh 10, iOS 7, Windows 5, Android 2 |

## 1.1.b: Interpret the metric 1's trends

**Shape.** Traffic is a single burst, not a trend. GA4 shows no visits before
Nov 28, 17 active users by Nov 29 and 24 by Nov 30, and the event chart peaks on
Nov 29 at about 1,200 events. That is the weekend we sent the link to testers.
All 24 users were new, and the top source is "(direct) / (none)", which means
people opened a link we sent them rather than finding Fitted through search. So
the number of users depends entirely on our outreach. There is no organic
discovery yet, and the curve will flatten as soon as we stop inviting people.

**Depth of use.** The visits were long and focused on the product. The average
engagement time was 6 min 29 s per user, and each user produced about 64 events
and 28 page views. The Virtual Fitting Room (the React app) accounts for 354 of
the 670 page views (53%) and was opened by 20 of the 24 users. The Inspiration
board (88 views, 11 users) and the Agent Architecture page (63 views, 12 users)
come next, well ahead of About (31) and Contact (9). In other words, testers went
past the landing page into the app, and many came back to it several times in
one visit. 41 sessions from 24 users also means some testers returned for a
second session.

**Device mix.** 9 of the 24 users (38%) were on a phone (7 iOS, 2 Android). That
is a large share for a tool built around photo uploads and voice recording, and
it confirms that the mobile layout of the Fitting Room and recording on phones
matter. That is why we tested the phone width before the presentation.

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
* **Short window.** About 3 days of real data is too short to measure retention (for example,
  whether users come back a week later) or weekly patterns.
* **Time zone.** Days are in UTC, so a Pacific-time evening visit counts toward
  the next day.

## 1.2.a: metric 2- provide a graphs/plots/visualizations

![Figure 2. How far people got in the Fitted journey](report_assets/metric2_feature_funnel.png)

*Figure 2.* Each step of the Fitted journey. The unit differs by row and is
shown in brackets:

* **Visited:** GA4 active users.
* **Signed in:** distinct Google accounts in the `sign_in_succeeded` log entries.
* **Every later step:** a count of successful actions in Cloud Logging:
  * Photos Picker sessions created
  * Gemini PhotoAnalysis calls
  * LookBuilder runs started (one StyleAnalyst call per run)
  * runs that returned looks (`looks_generated`)
  * Vertex AI try-on images

| Step → next step | What we measured |
|---|---|
| Visited → Signed in | 16 of 24 visitors signed in with Google (67%) |
| Signed in → Imported Google Photos | 21 Photos Picker sessions and 22 photos analyzed, from 16 accounts |
| Imported Google Photos → Used LookBuilder | 10 LookBuilder runs started |
| LookBuilder started → finished | 9 of 10 runs returned looks (90%) |
| Saved something | 7 of 17 users saved to My Closet, 50 `save_to_closet` events, plus 22 `Favorited Product` events (GA4, as of Nov 29) |

## 1.2.b: Interpret the metric 2's trends

**The biggest drop-offs.** Two thirds of visitors (16 of 24) signed in. That is
higher than we expected for a Google sign-in, probably because testers knew us.
The bigger drop is between bringing in photos and running LookBuilder. Testers
opened the Photos Picker 21 times and had 22 photos analyzed, but started only
10 LookBuilder runs. Importing photos and trying on clothes are quick and
visual, while LookBuilder asks for a written or spoken request and then a wait.
The cheap, instant features drew more use than the slow, thoughtful one.

**Reaching an AI result.** Once started, LookBuilder almost always finished: 9
of 10 runs returned looks. The one that failed did so because the user's
sign-in had expired, a bug we have since fixed. But the wait is long. The 9
runs took 48 s to 4 min 36 s, with a median of 2 min 27 s. Only 3 runs passed
the Judge in the first round, at about 50 s each. The other 6 needed 2–3
rounds, and 5 of them reached the 3-round limit with the verdict still
"revise". Fewer rounds is the most direct way to shorten the wait.

**Saving as a signal.** By Nov 29, 7 of 17 users (41%) had saved at least one
item to My Closet (50 saves), and testers favorited products 22 times. Saving
is the best sign that a result was worth keeping, and 41% is encouraging. We
cannot yet tell which source the saved items came from (LookBuilder, Find
Similar or the Inspiration board).

**What the funnel suggests.**

* **Run LookBuilder automatically after photos are imported.** It would use the
  analyzed Style DNA, so the step with the biggest drop-off needs no extra
  effort from the user.
* **Show partial looks while the critics are still working.** People would see
  results sooner, instead of waiting two minutes or more for the final set.
* **Record the source of each saved item.** This would show which feature
  produces the looks people keep.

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
* **Mixed units and windows.** The top of Figure 2 is GA4 users (Nov 28–30) and
  the lower steps are Cloud Logging action counts (Nov 29 evening – Dec 1).
  One person can open the Photos Picker several times, which is why the Photos
  step (21) is larger than the sign-in step (16). The step-to-step figures are
  indications, not true conversion rates. Our GA4 custom events (`Signed In`,
  `Imported Google Photos`, `Called Gemini API`, `Saved Look`) can give
  per-user counts in a GA4 Funnel exploration.
* **Very small numbers.** With 24 users at the top, one user is several
  percentage points. The rates are indicative only, and we did not compute
  confidence intervals because the sample is too small for them to be useful.
* **No result-quality measure.** The funnel shows that someone saved a look,
  not whether they liked the others or would buy the items.

## 1.3.a: metric 3- provide a graphs/plots/visualizations

![Figure 3. Server-side API calls per hour and response time per call type](report_assets/metric3_api_calls.png)

*Figure 3a.* Server-side external API calls per hour, in Pacific time, counted
from Cloud Logging and stacked: Gemini calls, and all other APIs (Google Photos
Picker, SerpApi Shopping, Vertex AI). The same calls are also sent to GA4 as the
`gemini_api_call` and `external_api_call` events, but we couldn't read GA4
through the API (see "How the numbers were collected"). *Figure 3b.* Response
time in seconds of each successful call, on a log scale, from the `durationMs`
field of each log entry. Only call types with at least 7 calls are shown. Each
box shows the median and the middle 50% of calls, and the whiskers extend to
1.5 times that range.

| Call type | Calls (n) | Median (s) | 90th percentile (s) | Error rate |
|---|---|---|---|---|
| Gemini: LookBuilder | 22 | 30.0 | 71.7 | 0% |
| Gemini: StyleFitCritic | 22 | 12.2 | 33.2 | 0% |
| Gemini: OccasionCritic | 22 | 10.3 | 20.2 | 0% |
| Gemini: ColorCritic | 22 | 5.9 | 10.4 | 0% |
| Gemini: Planner | 10 | 9.2 | 39.7 | 0% |
| Gemini: StyleAnalyst | 10 | 7.4 | 50.2 | 0% |
| Gemini: Presenter | 10 | 6.6 | 11.8 | 0% |
| Gemini: ShopTheLook.Ranker | 13 | 12.1 | 26.4 | 0% |
| Gemini: PhotoAnalysis | 24 | 6.4 | 22.7 | 8% |
| Gemini: VoiceParsing | 25 | 2.7 | 8.1 | 32% |
| Gemini: StyleScout | 18 | 0.1 | 8.4 | 67% |
| Vertex AI: virtual try-on | 24 | 8.9 | 21.8 | 0% |
| Vertex AI: image embedding | 98 | 1.1 | 2.6 | 0% |
| SerpApi: Google Shopping | 29 | 1.5 | 7.7 | 7% |
| Google Photos Picker: all calls | 234 | 0.1 | 0.3 | 0.4% |

Medians and 90th percentiles in this table include failed calls. A failed call
returns quickly, which is why StyleScout's median is 0.1 s.

Totals for the window: **221 Gemini calls** and **385 other API calls**:

* Google Photos Picker: 234
* Vertex AI: 122
* SerpApi: 29

The busiest hour was Nov 30, 1–2 pm Pacific, with 128 calls.

## 1.3.b: Interpret the metric 3's trends

**Calls per LookBuilder run.** In this window, 10 LookBuilder runs made
92 agent calls to Gemini:

* StyleAnalyst: 10
* Planner: 10
* LookBuilder: 22
* the three critics: 22 each, 66 in all
* Presenter: 10

That is about 12 Gemini calls per run, or 2.2 build-and-critique rounds per run
on average. Each extra round costs 4 more calls: one LookBuilder call and three
critic calls. The rest of the 221 Gemini calls come from cheaper single-call
features: photo analysis, voice parsing, Find Similar and Shop the Look. The
"other" APIs are many but cheap. 173 of the 234 Photos Picker calls are status
checks while the user picks photos, and they take under 0.1 s each.

**What makes users wait (Figure 3b).** LookBuilder is by far the slowest call.
Its median is 30 s and its 90th percentile 72 s, because it writes three
complete outfits with reasons in one response. StyleFitCritic is next (median
12 s), as it judges fit against the person's own photos. These two calls
account for most of each round. Since the three critics run in parallel, a round
takes about as long as LookBuilder plus the slowest critic, roughly 40 s. Over 2–3
rounds that adds up to the 2.5-minute median wait in Metric 2. Everything that
isn't an agent call is fast:

* Vertex try-on: 8.9 s
* SerpApi search: 1.5 s
* Vertex embeddings: 1.1 s
* Photos Picker: under 0.3 s

This is why we stream every agent step to the screen live, and why fewer rounds
and a shorter LookBuilder output are the best ways to speed things up.

**Error rates.** The agent pipeline itself had no errors: LookBuilder, all three
critics, Planner, StyleAnalyst and Presenter succeeded every time. The errors
were concentrated in the first two hours of testing, on Nov 29 between 7:30 and
10:20 pm. That is visible in Figure 5 and explained in section 2.2:

* **StyleScout (67% errors):** called a retired Gemini model.
* **VoiceParsing (32% errors):** hit the free-tier quota and Gemini overload.

Neither failure appears after Nov 30, 5:20 pm.

**What it means for Fitted.** Rate limits, not speed, were our first real
scaling problem. 8 calls were rejected by the Gemini free tier within a single
evening of testing. That is why the app now has per-user daily limits
(`usageLimits.js`) and automatic retries for 503 errors. Before a public launch
Fitted would need to:

* move to a paid Gemini tier
* cache each user's Style DNA so StyleAnalyst isn't repeated
* stop at 2 rounds when the critics only disagree slightly, which saves 4
  calls and about 40 s per run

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
* **Gaps are quiet hours, not outages.** The empty hours in Figure 3a
  (Nov 30, 2–11 am and Dec 1, 12–5 am Pacific) are nights, when no testers were
  active. The log covers only about 37 hours, so it says nothing yet about
  weekly patterns or how the app behaves under steady load.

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

**Results.** Logs Explorer query for the frontend entries:

```
logName="projects/fitted-project2/logs/fitted-api-requests"
jsonPayload.source="frontend"
```

The frontend wrote **71 entries** in the window (10% of the log), of which 27
are at `ERROR` severity. A real entry, written when a LookBuilder run finished
on Dec 1:

```json
{ "timestamp": "2026-12-01T16:18:09.948Z", "severity": "INFO",
  "source": "frontend", "api": "frontend", "event": "looks_generated",
  "detail": { "durationMs": 146734, "iterations": 2, "verdict": "pass" } }
```

| Frontend event | Entries |
|---|---|
| `sign_in_succeeded` | 29 (16 distinct accounts) |
| `style_scout_failed` | 12 |
| `looks_generated` | 9 |
| `preferences_save_failed` | 8 |
| `style_scout_run` | 6 |
| `looks_generate_failed`, `try_on_failed`, `imagine_angle_failed` | 2 each |
| `text_style_request_failed` | 1 |

What the frontend log told us:

* **The user's side of the wait.** `looks_generated` records what the user
  experienced: the whole LookBuilder run took 146.7 s, with 2 rounds, ending in
  a pass. The backend log only times each Gemini call separately. This entry is
  where the 2 min 27 s median wait in Metric 2 comes from.
* **The cause of each failure, as the user saw it.** Most frontend errors are the user's
  side of a backend failure: the 12 `style_scout_failed` entries match the
  backend's retired-model errors. Three show problems that the backend alone
  could not explain:
  * `preferences_save_failed` with Firestore `5 NOT_FOUND` (7 entries)
  * `try_on_failed` with "That upload is too large" (2 entries)
  * `looks_generate_failed` with "Invalid or expired ID token" (1 entry)
* **What we changed because of them.**
  * **NOT_FOUND:** the server was connecting to Firestore's `(default)`
    database, but our database is named `fitted-project2`. Fixed on Nov 29 at
    10:10 pm, six minutes after the last NOT_FOUND entry.
  * **Upload too large:** a layered try-on sent several full-size photos at
    once. The browser now shrinks images to 1,600 px before uploading.
  * **Expired token:** Google ID tokens expire after one hour, but the page still
    showed the user as signed in. The app now signs the user out when the token
    expires and signs them back in with One Tap.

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

**Results.** The backend wrote **606 of the 700 entries** (87%), 32 of them at
`ERROR` severity.

![Figure 4. Cloud Logging entries by source / API](report_assets/logging_by_source.png)

*Figure 4.* Count of log entries in `fitted-api-requests` from Nov 29, 7:32 pm
to Dec 1, 8:43 am (Pacific), grouped by `source / api`. Total: 700 entries;
618 `INFO`, 59 `ERROR`. The 23 "other / plain-text" entries are diagnostic
records that the Node.js logging library writes by itself; they are not API calls.

**Share by API.** By API, the 606 backend entries break down as:

* **Google Photos Picker: 234.** 173 of these are status checks while the user
  is still picking photos, about 8 per import.
* **Gemini: 221.**
* **Vertex AI: 122.** 98 image embeddings for StyleScout, 24 try-on images.
* **SerpApi: 29.**

So most entries are cheap bookkeeping calls, and the expensive ones (Gemini
and Vertex try-on) are about 40%.

**Typical durations.** See Figure 3b and the table in 1.3.a. The Photos Picker
answers in under 0.3 s and SerpApi in about 1.5 s. Agent calls to Gemini take
6–30 s at the median. For one LookBuilder run, the entries appear in this order:

1. StyleAnalyst
2. Planner
3. LookBuilder
4. the three critics, logged within a few seconds of each other

The critics finishing so close together shows that they run in parallel.

![Figure 5. Backend errors by cause](report_assets/logging_errors.png)

*Figure 5.* The 32 backend `ERROR` entries grouped by the cause in their
`error` field. Each failure is counted once, at the backend. The 27 frontend
`ERROR` entries are mostly the same failures seen from the browser.

**The errors: what each told us and what we changed.** All times are Pacific.

* **Retired Gemini model, 404 (16 entries, Nov 29 7:33–8:33 pm).**
  * StyleScout, Find Similar's StyleReader and text request parsing were
    still calling `gemini-2.0-flash`, which Google has retired.
  * We moved every call to `GEMINI_MODEL=gemini-3.8-flash`, documented on
    Nov 29 at 8:37 pm.
  * There have been no 404 errors since, and StyleScout ran successfully on
    Nov 30.
* **Free-tier quota, 429 (8 entries, Nov 29 8:53 pm – Nov 30 5:19 pm).**
  * One evening of testing used up the free-tier daily limits for
    `gemini-3.8-flash` (voice parsing, photo analysis) and for
    `gemini-2.5-flash-image` (Imagined Angle).
  * We added per-user daily limits stored in Firestore.
  * The ADK agents no longer retry a 429, since retrying a daily quota only
    wastes calls.
  * The user now sees a short, readable message instead of the raw error.
* **Gemini overloaded, 503 (3 entries, Nov 29 8:49–8:54 pm).** "High demand"
  responses. These are now retried with backoff.
* **SerpApi key not set, 401 (2 entries, Nov 29 8:56–10:18 pm).**
  * The Cloud Run service was missing a valid `SERPAPI_API_KEY`.
  * After we set it, all 27 searches from 10:33 pm on succeeded.
* **One-offs.**
  * One Google Photos Picker 500 on a status check. The next check succeeded.
  * One reply that wasn't valid JSON, in voice parsing.
  * One network failure reaching Gemini.

Without these log entries, the 404 and 401 errors would have looked to users
like "the feature doesn't work". The `error` field named the exact model and
the exact key, which made each one a configuration fix that took minutes.

## How to regenerate the figures

```bash
python3 -m pip install --user --only-binary=:all: "cryptography<44" google-analytics-data google-cloud-logging matplotlib
gcloud auth application-default login
# Cloud Logging only (Google blocks the Analytics scope for our university account):
python3 scripts/analytics_report.py --skip-ga4 --project fitted-project2 --days 14 \
  --out docs/analytics-report/report_assets
# Figures 1, 2, 3 and 5 as they appear in this report (from the files above plus the GA4 web numbers):
python3 scripts/report_figures.py docs/analytics-report/report_assets docs/analytics-report/report_assets
```

`analytics_report.py` writes `summary.json`, `log_samples.json`, Figure 4 and
`log_entries.json`, which holds every entry so each number here can be checked.
`log_entries.json` stays local and is not committed, because it contains user ids.
