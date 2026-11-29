# Project 2 screenshot guide

How to capture each required screenshot for Fitted. The live site is
https://fitted-254620344303.us-central1.run.app (Google Cloud project
`fitted-project2`). Take Mac screenshots with **Cmd + Shift + 4**: drag to
capture an area, or press Space and then click to capture a window. Name
the files with the numbers below so they're easy to put in order.

**Before you start**

- Deploy the latest code (`gcloud run deploy fitted --source . --region us-central1`).
- Add each teammate's Gmail as a **test user**: Google Cloud Console →
  APIs & Services → OAuth consent screen → Audience → Test users. While the
  app is in Testing mode, only test users can sign in.
- Use a separate Chrome profile for each teammate, so two people can be
  signed in side by side.

---

## 1. Results for each user (at least 2 people)

One screenshot per teammate (01a-marianna.png, 01b-alexandra.png, …).

1. Sign in with Google as that teammate, in their own Chrome profile.
2. Go to **Google Photos** → **Import from Google Photos** and choose 2–3 of
   *their own* outfit photos.
3. Go to **Fitting Room**, record a request (for example "a dinner outfit
   under $250, no yellow"), then click **Generate looks**.
4. Screenshot the whole result. Include:
   - the "Signed in as …" name, so the account is visible
   - the looks
   - the **Agents at work** panel

Each person's photos and request give a different Style DNA and different
looks. That difference is what this screenshot proves. You can also show
both users' `users/{uid}` folders in Firestore (section 4).

## 2. Add a new image to the social network account → output changes

For Fitted, the "social network" is **Google Photos**, reached through the
Google Photos Picker API.

1. **02a-before.png:** run Generate looks once and screenshot the result,
   including the Style DNA under *How these looks were made*.
2. **02b-new-photo.png:** on your phone or at photos.google.com, upload a
   new photo with a clearly different style (for example a streetwear
   outfit if your others are tailored). Screenshot it in Google Photos.
3. **02c-imported.png:** in Fitted, go to **Google Photos** → **Import from
   Google Photos**, pick the new photo, and screenshot it in the grid.
   Open **How Gemini read this** to show what Gemini saw in it.
4. **02d-after.png:** generate looks again and screenshot the result. The
   Style DNA keywords and the looks now reflect the new photo. The Memory
   step also shows that it refined the previous DNA.

## 3. Audio → change in output

1. **03a-recording.png:** in Fitting Room, click record and say a request,
   for example "Something for a beach wedding, under two hundred dollars,
   no black." Screenshot while the timer is running.
2. **03b-parsed.png:** after you submit, screenshot the parsed request:
   - the transcript
   - occasion, budget and avoid list
   - **How Gemini heard this**, opened: audio type and size, prompt, model,
     `styleRequestSchema`, and the returned JSON
3. **03c-output.png:** generate looks and screenshot them.
4. **03d-changed.png:** record a different request (for example "a winter
   office outfit, under $400"), generate again, and screenshot. The looks
   change to match. A budget or avoid rule failing in round 1 shows up as
   a second LookBuilder round in the trace.

## 4. Data stored in the Google database (Firestore)

Go to console.cloud.google.com/firestore/databases/-default-/data?project=fitted-project2
or the Firebase console → Firestore Database. Open `users` → a user's uid,
then screenshot each subcollection (04a … 04g):

| Collection | What it holds | Written by |
|---|---|---|
| `users/{uid}` | profile (name, email) | sign-in |
| `users/{uid}/photoAnalyses` | Gemini's analysis of each photo | `geminiService.analyzeOutfitPhoto` |
| `users/{uid}/styleRequests` | the parsed voice/text request (with transcript) | `geminiService.parseVoiceRequest` |
| `users/{uid}/lookSets` | each run: Style DNA, looks, critique, plan, agent steps | `orchestrator.js` |
| `users/{uid}/agentMemory/profile` | Memory: last Style DNA, rule counts, lessons | `agents/memory.js` |
| `users/{uid}/closet/main` | My Closet (hearted items) | `routes/closet.js` |
| `users/{uid}/usage/{date}` | Find Similar runs per day | `services/usageLimits.js` |

Show **two different uids**: it doubles as proof for section 1.

## 5. How the app uses the Gemini API (photos and audio)

1. **05a-photo-call.png:** Google Photos tab → open **How Gemini read this**
   under a photo. It shows:
   - the API (`models.generateContent`) and model
   - the inputs: `image/jpeg` and its size, plus the prompt
   - the JSON response schema (`photoAnalysisSchema`)
   - the time taken
   - the Firestore path the result was saved to
   - the returned JSON
2. **05b-audio-call.png:** same thing for audio. In Fitting Room, open **How
   Gemini heard this** after recording. It shows `audio/webm`, the prompt,
   `styleRequestSchema` and the returned JSON with `rawTranscript`.
3. **05c-code.png:** screenshot the code that makes both calls:
   - `backend/services/geminiService.js`: `analyzeOutfitPhoto` and
     `parseVoiceRequest`. Each sends `inlineData` (the image or audio bytes)
     plus a text prompt to `generateContent`, with `responseMimeType:
     application/json` and a `responseSchema`.
   - `backend/agents/schemas.js`: the schemas.
4. **05d-logs.png:** Cloud Console → Logging → Logs Explorer, query
   `logName="projects/fitted-project2/logs/fitted-api-requests"`. Every
   Gemini call is logged, with its label (`PhotoAnalysis`, `VoiceParsing`,
   `StyleAnalyst`, …) and duration.

## 6. ADK use and deployment of the agents

**ADK use** (`adk/fitted_stylist/agent.js`, Google ADK for JavaScript):

1. **06a-adk-code.png:** the agent tree at the top of `agent.js`, plus the
   `new SequentialAgent / LoopAgent / ParallelAgent / LlmAgent /
   FunctionTool` lines.
2. Run the ADK Dev UI locally:
   ```bash
   cd ~/Desktop/fitted/adk
   npm install
   echo "GEMINI_API_KEY=your-key" > fitted_stylist/.env
   npm run web
   ```
   Open http://localhost:8000 and pick `fitted_stylist`. Attach an outfit
   photo, then type "Dinner outfit under $250, no yellow".
3. **06b-adk-run.png:** the chat, showing each agent's events in order:
   - StyleAnalyst
   - Planner, with its `split_budget` and `search_catalog` tool calls
   - LookBuilder, then the three critics
   - Judge
   - Presenter
4. **06c-adk-event.png:** click a Planner event to show the function call
   and its response.
5. **06d-adk-state.png:** the **State** tab, showing `style_dna`, `plan`,
   `looks`, `rule_check`, `critique` and `rounds`.
6. **06e-adk-graph.png:** the agent graph view, if your ADK version shows
   one.
7. Optional, **06f-adk-test.png:** `npm test`, which runs the real ADK
   runner offline with a fake model and passes. It covers 2 rounds, the
   rule override and the early exit.

**Deployment:**

1. **06g-deploy-main.png:** the Terminal output of
   `gcloud run deploy fitted --source . --region us-central1` ending in
   *Service URL: …*. This is the web app plus the Express agent pipeline.
2. Deploy the ADK agents as their own Cloud Run service:
   ```bash
   cd ~/Desktop/fitted/adk
   npx adk deploy cloud_run . --project fitted-project2 --region us-central1 \
     --service-name fitted-adk-agents --with-ui
   gcloud run services update fitted-adk-agents --region us-central1 \
     --update-env-vars GEMINI_API_KEY=your-key
   ```
   **06h-deploy-adk.png:** screenshot the Terminal output.
3. **06i-cloud-run.png:** Cloud Console → Cloud Run, showing both `fitted`
   and `fitted-adk-agents`. Open `fitted-adk-agents` and screenshot the
   revision and URL.
4. **06j-adk-cloud.png:** the deployed ADK Dev UI running the agent in the
   cloud.
   - If you didn't allow public access, view it privately with
     `gcloud run services proxy fitted-adk-agents --region us-central1`
     and open http://localhost:8080.
   - After grading, delete the service so nobody can use your Gemini key:
     `gcloud run services delete fitted-adk-agents --region us-central1`.
