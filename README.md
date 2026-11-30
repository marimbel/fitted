# Fitted

An AI-powered fashion and virtual try-on platform, built for a graduate
Web Systems course. Fitted started as a Project 1 frontend-only
prototype and is now a real full-stack app for Project 2: a React
frontend, an Express backend, a multi-agent Gemini pipeline, Google
sign-in with Google Photos import, Firestore persistence, and
Cloud Run deployment.

A user signs in with Google, imports or uploads photos, records a
spoken style request, and asks Fitted for look recommendations. Behind
that request, a team of agents (described below, under
**AI Agent Architecture**) analyzes the photos, builds candidate
outfits from the product catalog, and critiques them against both
hard rules and style judgment before returning a result. The user can
then try any look on for real with Vertex AI's Virtual Try-On model.
What's still mocked is which agent decides to call it -- see
**What's Not Yet Built**.

## Project Description

Fitted is designed like a real early-stage fashion startup would build
it: a small set of marketing/informational pages (Home, About,
Contact) built with traditional HTML/CSS/JS, plus a product-facing
single-page application (the "Virtual Fitting Room") and a Login page,
both built with React, all talking to a real Express backend. The
whole site shares one visual design system — a minimal, editorial,
neutral color palette meant to feel like a premium fashion brand
rather than a generic SaaS dashboard.

## Technologies

- **HTML5 / CSS3 / vanilla JavaScript** — Home, About, Contact,
  Architecture, and Inspiration pages
- **Bootstrap 5** (via CDN) — responsive grid, navbar collapse, form styling
- **React 18** — the App (Virtual Fitting Room) and Login pages
- **React Router** (`HashRouter`) — client-side navigation inside the App SPA
- **Vite** — development server and production build tool, configured as a
  multi-page app (see `frontend/vite.config.js`) so the static pages and the
  two React entry points build into one `dist/` folder together
- **Node.js + Express** (`backend/`) — the real API: authentication,
  photo analysis, look generation, logging, and analytics
- **Gemini API** (`@google/generative-ai`) — every agent's structured
  reasoning call (see **AI Agent Architecture**)
- **Google Identity Services + Google Photos Picker API** — real
  Google sign-in and photo import
- **Firebase Authentication** (`firebase` in the browser,
  `firebase-admin` on the server) — the second real sign-in: email +
  password accounts (see **Authentication & Security**)
- **express-rate-limit** — per-IP request limits on the API (see
  **Authentication & Security**)
- **@imgly/background-removal** (client-side WASM/ONNX, `frontend/src/hooks/useBackgroundRemoval.js`) —
  strips the backdrop out of the real try-on image in the browser so only
  the person's silhouette sits on the Stage's chosen color; no server
  round-trip or API key involved
- **Firestore** (`@google-cloud/firestore`) — persistence for photo
  analyses, style requests, and generated look sets
- **Google Cloud Logging + Google Analytics 4** — structured server
  logs and client/server usage analytics
- **Docker + Cloud Run** — single-container production deployment (see
  **Docker Deployment**)

## Project Structure

The repo is split into a `frontend/` (the React + static-HTML client
described below) and a `backend/` (the Express API — see inline
comments in `backend/app.js` and the Project 2 proposal response doc
for its architecture):

```
fitted/
├── frontend/                  # Everything described in this README
│   ├── index.html              # Home (static HTML/CSS/JS)
│   ├── about.html               # About (static HTML/CSS/JS)
│   ├── contact.html              # Contact (static HTML/CSS/JS)
│   ├── architecture.html          # Architecture (static HTML/CSS/JS)
│   ├── inspiration.html            # Inspiration / Look Book (static HTML/CSS/JS)
│   ├── app.html                   # Mounts the React "Virtual Fitting Room" SPA
│   ├── login.html                  # Mounts the React Login page
│   ├── vite.config.js              # Multi-page build configuration
│   ├── package.json
│   ├── public/                     # Static assets, copied as-is by Vite
│   │   ├── css/                    # shared.css (design system) + per-page CSS
│   │   │                           #   (architecture.css, inspiration.css, etc.)
│   │   ├── js/                     # main.js (shared) + contact.js, inspiration.js
│   │   └── images/                 # Local placeholder/hero images (product photos
│   │                                #   are real retailer-hosted URLs instead -- see
│   │                                #   src/data/products.js; images/inspiration/
│   │                                #   holds the look-book photos)
│   └── src/                         # React source (used by app.html & login.html)
│       ├── App.jsx                   # Root of the Fitting Room SPA (routing + state)
│       ├── LoginApp.jsx                # Root of the Login page
│       ├── main-app.jsx                 # React entry point for app.html
│       ├── main-login.jsx                # React entry point for login.html
│       ├── components/                     # Reusable React components
│       ├── pages/                           # Shop / Fitting Room / My Looks / Google Photos pages
│       ├── data/products.js                   # Mock product catalog
│       ├── services/apiClient.js               # Shared fetch wrapper to the backend
│       └── styles/                               # React-page-specific CSS
├── backend/                   # Project 2 Express API (auth, Photos, Gemini, Firestore)
│   ├── app.js                  # Entry point; also serves frontend/dist in production
│   ├── routes/ middleware/ services/ agents/ config/ data/ utils/ tests/
│   └── package.json
├── DockerContainer/            # Legacy Project 1 submission: Apache-only static-site image
│   ├── Dockerfile
│   └── README.md
├── Dockerfile                  # Project 2: combined frontend+backend Cloud Run image
└── README.md                            # (this file)
```

## Pages

| Page | File | Built with |
|---|---|---|
| Home | `index.html` | HTML/CSS/JS + Bootstrap |
| About | `about.html` | HTML/CSS/JS + Bootstrap |
| Contact | `contact.html` | HTML/CSS/JS + Bootstrap |
| Architecture | `architecture.html` | HTML/CSS/JS + Bootstrap |
| Inspiration (Look Book) | `inspiration.html` | HTML/CSS/JS + Bootstrap |
| App (Virtual Fitting Room) | `app.html` → `src/App.jsx` | React + React Router |
| Login | `login.html` → `src/LoginApp.jsx` | React |

## React Components

All components live in `src/components/`:

- **Navbar** — the main Fitted site navigation, re-implemented in React so
  it can appear on both the App and Login pages.
- **SpaTabs** — the Fitting Room SPA's own internal navigation
  (Shop / Fitting Room / My Looks / Google Photos), kept conceptually
  separate from Navbar.
- **ProductCard** — a single product's image, name, category, price,
  favorite (heart) button, Select button, and an "Add to Closet" button.
  The heart icon and "Add to Closet" are two controls for the exact same
  favorite state (`favoriteIds`), not separate lists -- clicking either
  one toggles the other too. The whole card is also HTML5-draggable
  (`draggable` + `onDragStart`, setting the product id as the drag
  payload): dragging it onto the Fitting Room's Stage is an alternative
  to clicking "Select" for adding it to the try-on queue (see TryOnPanel
  below).
- **ProductGrid** — lays out a list of products as ProductCards using
  Bootstrap's responsive grid classes; shows an empty-state message when
  the list is empty.
- **CategoryFilter** — the All / Tops / Outerwear / Dresses / Bottoms / Shoes pills.
- **PhotoUploader** — a compact control (not its own preview box) that lets
  the user choose a photo from their computer via the FileReader API
  (nothing is uploaded to a server until "Try It On" is clicked); the
  actual preview renders inside TryOnPanel's Stage below. Importing from
  Google Photos moved to its own **Google Photos** tab (`GooglePhotosPage`,
  below) so the picker's errors and the imported-photo grid have room to
  breathe instead of crowding the Stage toolbar.
- **SelectedProduct** — shows the Fitting Room's current try-on QUEUE
  (every product selected via "Select" or dragged onto the Stage, not
  just one), each with its own remove button and a running total, plus
  the "Try It On" (or "Try On N Items") button, which is disabled with
  an explanatory hint until the user has both uploaded a photo and
  signed in with Google (the real Virtual Try-On call requires an
  authenticated request).
- **TryOnPanel** — the Fitting Room's full-width "Stage": a white (or
  user-selected-color, now including three pastels -- pale pink, pale
  blue, pale yellow) backdrop that shows the uploaded photo, then a
  loading state, then the real generated try-on image with its own
  background stripped out client-side (`useBackgroundRemoval.js`, see
  **Technologies**) so only the person's silhouette sits on the chosen
  backdrop, plus a subtle mouse-driven 3D tilt (a CSS effect on one real
  photo, not a second camera angle). Once a real result exists, Front /
  Side / Back tabs let the user ask Gemini to *imagine* a side or back
  view from that one photo; each imagined image carries an always-visible
  "AI-Imagined" badge directly over the image (not just a caption) so it
  can never be mistaken for a real photo -- see the Vertex AI Virtual
  Try-On and Gemini Image Generation entries under **APIs and tools used
  to build this**. The Stage is also the HTML5 drop target for
  ProductCard's drag-and-drop (`onDragOver`/`onDrop`, with an
  `is-drag-over` dashed-border state while something is dragged over
  it) -- an alternative to clicking "Select". When more than one
  product is queued, "Try It On" chains one real Virtual Try-On call
  per item, feeding each result back in as the next call's photo, so
  items visually layer onto the same person one at a time (see
  `FittingRoomPage.handleTryOn` and the next section).
- **GoogleSignInButton** — a Fitted-styled "Sign in with Google" button
  that opens a small popup with Google's own official button inside it;
  reused on both the Login page and the Fitting Room, backed by the
  shared `useGoogleAuth` hook.
- **FavoritesButton** — the reusable heart-icon toggle used inside
  ProductCard.
- **LoginForm** / **RegisterForm** — the Login page's two Project 1
  demo forms (never contact a server, by design).
- **EmailAuthCard** — the Login page's REAL email + password card
  (sign in / create account), backed by Firebase Authentication through
  `services/emailAuthService.js`.
- **Modal** — the generic "popup nested in the page" (backdrop + panel
  + close button) the three popups below are built on. It's a real DOM
  element inside the React tree, never a new window.
- **AddStylesModal** — the Fitting Room's "+ Add more Styles" popup: a
  search box you can type into, or (signed in) speak into, reusing
  StyleRequestRecorder. Typed text filters the product grid and, when
  signed in, is parsed by Gemini into the same structured style request
  a voice recording produces (`POST /api/audio/parse-text`).
- **ExploreStyleModal** — "Explore Your Style": asks whether to explore
  *by style* (the Inspiration page's archetypes — coastal minimalism,
  quiet luxury, … — each one a real StyleScout call using that
  archetype's photo, plus a link to it in Inspiration) or *by item*
  (tops, outerwear, dresses, bottoms, shoes — a shortcut into the
  category filter).
- **StyleScoutResultsPanel** — shows what StyleScout matched for the
  chosen archetype.
- **LookBuilderModal** — the "LookBuilder" photo quiz: Men / Women /
  Unisex → up to five "which do you prefer?" photo pairs (the example
  photos in `LookAgentBuilder/`, tagged by style) → season → the kind
  of piece for that season. The answers become a style request for the
  same agent pipeline a spoken request feeds, and are saved to the
  user's Firestore profile as preferences.

## React State Demonstrations

- **Lifted state** — `src/App.jsx` owns `photo`, `selectedProduct`,
  `favoriteIds`, and `photoAnalyses` with `useState`, and passes them (plus
  setter functions) down as props to `ShopPage`, `FittingRoomPage`,
  `MyLooksPage`, and the new `GooglePhotosPage`. This is why selecting a
  product in the Shop page is still selected when you switch to the Fitting
  Room tab, and why a photo imported on the Google Photos tab is available
  immediately in the Fitting Room. `App.jsx` also owns a second, separate
  piece of lifted state, `selectedProducts` (an array), used only by the
  Fitting Room's multi-item try-on queue -- it coexists with the single
  `selectedProduct` pointer rather than replacing it, so Shop/My Looks'
  single-selection behavior above is unaffected.
- **Array state / toggling membership in a list** — `handleToggleProduct`
  (`FittingRoomPage.jsx`) adds or removes a product from `selectedProducts`
  by id, the standard React pattern for "is this item in the list" state
  (`array.some(...)` to check, `[...array, item]` / `array.filter(...)` to
  update) -- used here for the try-on queue, independently of the
  `favoriteIds` array that already demonstrated the same pattern for
  favorites.
- **Sequential async state in a loop** — `handleTryOn`'s chained
  Virtual Try-On calls (`FittingRoomPage.jsx`) `await` one `POST
  /api/try-on` call per queued product inside a `for` loop (deliberately
  not `Promise.all`, since each call needs the PREVIOUS call's generated
  image as its input), updating a `tryOnStepLabel` string state between
  iterations so the Stage can show "Adding X (2 of 3)..." while it works.
- **Async state / loading states** — `FittingRoomPage.jsx` tracks
  `tryOnStatus` (`"idle" | "loading" | "done"`) around the `await
  requestTryOn(...)` call (one real `POST /api/try-on` call), and
  `TryOnPanel.jsx` renders a different UI for each value.
- **Persisted state via a side effect** — `useGoogleAuth.js` restores a
  saved Google session from `localStorage` in a mount-only `useEffect`,
  and a second `useEffect` (watching `[idToken, profile, accessToken]`)
  writes it back out whenever sign-in state actually changes, so signing
  in on the Login page keeps the user signed in on the App page too.
- **Component-local state** — `RegisterForm.jsx` and the category filters in
  `ShopPage.jsx` / `FittingRoomPage.jsx` manage their own `useState` because
  nothing outside those components needs to see every keystroke or filter
  change.
- **Controlled inputs** — `LoginForm.jsx`'s username/password fields are
  fully controlled by `LoginApp.jsx`'s state, which is what makes it
  possible to auto-fill them after "Create Account" is submitted (see
  `LoginApp.handleAccountCreated`).
- **Derived/computed values** — `useMemo` in `FittingRoomPage.jsx` and
  `ShopPage.jsx` recomputes the filtered product list only when the active
  category changes.

## Bootstrap Features

- Responsive navbar with the `navbar-expand-lg` + `navbar-toggler` +
  `collapse` pattern (collapses to a hamburger menu below the `lg`
  breakpoint) — used on every page, including inside the React `Navbar`
  component.
- Bootstrap's grid system (`row`/`col-*`) for the Home page hero, the
  "How Fitted Works" three-column steps, the About page's three-column
  values section, and the Contact page's two-column layout.
- Bootstrap form classes (`form-control`, `form-label`,
  `was-validated`/`invalid-feedback`) on the Contact page for validation
  styling.

## JavaScript Interactions

- **Contact form validation** (`public/js/contact.js`) — uses the
  constraint-validation API (`form.checkValidity()`) and toggles a
  confirmation message with `classList`.
- **Scroll-reveal animation** (`public/js/main.js`) — an
  `IntersectionObserver` fades sections into view as the user scrolls,
  used on Home and About.
- **Active nav-link highlighting** (`public/js/main.js`) — reads
  `window.location.pathname` to mark the current page's nav link.
- **Responsive Bootstrap navbar collapse** — the hamburger menu toggle on
  every page (Bootstrap's own JS bundle).
- **Photo upload + preview, product selection, favoriting, simulated
  try-on, and the Login/Create Account flow** — all implemented as React
  event handlers and state updates (see the React State Demonstrations
  section above).
- **HTML5 Drag and Drop** (`ProductCard.jsx` + `TryOnPanel.jsx`) —
  `draggable` + `onDragStart` on each product card (sets the product id
  as the drag payload via `event.dataTransfer`), and `onDragOver`
  (calling `event.preventDefault()`, required for `onDrop` to fire) +
  `onDrop` on the Stage, which reads the id back out and adds that
  product to the try-on queue -- an alternative to clicking "Select".

## Running Locally

```bash
cd frontend
npm install
npm run dev
```

Vite will print a local URL (typically `http://localhost:5173`). From
there:

- `/` or `/index.html` → Home
- `/about.html` → About
- `/contact.html` → Contact
- `/architecture.html` → Architecture
- `/inspiration.html` → Inspiration (Look Book)
- `/app.html` → Virtual Fitting Room SPA
- `/login.html` → Login

## Building the React Application

```bash
cd frontend
npm run build
```

This runs Vite's production build for **all seven pages** (not just the
React ones) and outputs everything to `frontend/dist/`. Preview the
production build locally with:

```bash
npm run preview
```

## Authentication & Security

**Two real ways to sign in**, both on the Login page, both ending in the
same place:

| | Sign in with Google | Email + password |
|---|---|---|
| Who checks the credentials | Google Identity Services | Firebase Authentication |
| What the browser gets | a Google ID token | a Firebase ID token |
| How the backend verifies it | `google-auth-library` (`middleware/verifyGoogleToken.js`) | Firebase **Admin SDK** (`config/firebaseAdmin.js`) |
| The user's `uid` | Google's `sub` | the Firebase uid |

Every protected route uses one middleware, `middleware/verifyAuthToken.js`,
which accepts either token and sets the same `req.user`, so the rest of
the backend never needs to know which kind of account it is. Everything
a user owns lives under `users/{uid}` in Firestore either way. (The two
are separate accounts — signing in with Google and with email using the
same address gives two profiles; they aren't linked.)

**Where the password goes.** It is typed in the browser and sent by the
Firebase client SDK, over HTTPS, directly to Firebase Authentication,
which salts and hashes it (scrypt) before storing it. It never reaches
Fitted's Express server and is never written to Firestore or
`localStorage` — so there is no password for our code to encrypt, and
none of ours to leak. That is the answer to "encryption on the client
side / server side": HTTPS encrypts it in transit, Firebase hashes it
at rest, and our own code deliberately never handles it.

**Email sign-up, step by step** (`services/emailAuthService.js` →
`backend/routes/auth.js`):
1. `createUserWithEmailAndPassword` — Firebase creates the account and
   returns an ID token.
2. `POST /api/auth/register` with that token — the Admin SDK verifies
   it, the profile is written to Firestore at `users/{uid}`
   (`email`, `name`, `username`, `preferences`, `createdAt`,
   `lastLoginAt`), and the response is
   `{ success: true, message: "User account created", user }`.
3. Signing in later is `signInWithEmailAndPassword` →
   `POST /api/auth/login`, which records `lastLoginAt` and returns the
   saved profile.
4. `PUT /api/auth/preferences` saves style preferences (today: the
   LookBuilder quiz's gender / style / season / category) on the same
   profile document, for either kind of account.

**Rate limiting / "what about DDoS?"** `middleware/rateLimiters.js`
(express-rate-limit) caps requests per IP: 1,000 per 15 minutes across
`/api`, and 30 per 15 minutes on register/login. Past the limit the
answer is `429 Too Many Requests` before any route code (or any paid
Gemini / Vertex AI call) runs. That covers a runaway script or a
brute-force attempt; Firebase also throttles repeated bad passwords on
its side, and Cloud Run absorbs ordinary spikes by scaling. A genuine
distributed attack is handled in front of the app (Cloud Armor on a
load balancer), which is outside this project's scope.

**One-time Firebase setup** (needed before the email card works — until
then it shows a "not set up yet" note and Google sign-in is unaffected):
1. In the [Firebase console](https://console.firebase.google.com), *Add
   project* → choose the existing Google Cloud project
   (`fitted-project2`), so Firebase and Firestore share one project.
2. *Build → Authentication → Sign-in method* → enable **Email/Password**.
3. *Project settings → Your apps → Web app* → copy `apiKey`,
   `authDomain`, `projectId` into `frontend/.env` **and**
   `frontend/.env.production` as `VITE_FIREBASE_API_KEY`,
   `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID` (these
   identify the project; they are not secrets).
4. *Authentication → Settings → Authorized domains* → add the deployed
   `*.run.app` domain (localhost is there by default).
5. Redeploy. No new backend env var is needed when Firebase lives in
   the same project as `GCP_PROJECT_ID`.

## LookBuilder example photos

The photo quiz uses the pictures in `LookAgentBuilder/`, one folder per
style + gender (`streetwear men/`, `businesscasualwomen/`, …). To add
or change photos, edit those folders and run:

```bash
python3 scripts/build_lookbuilder_photos.py   # needs: pip install Pillow
```

It writes web-sized copies to `frontend/public/images/lookbuilder/` and
regenerates `frontend/src/data/lookBuilderPhotos.js` (which photo is
which style/gender). The seasons and per-season categories the quiz
asks about live in `frontend/src/data/lookBuilderTaxonomy.js`.

## Docker Deployment

The real deployment is the root **`Dockerfile`**: the Express backend,
also serving the built frontend from the same origin, so the whole app
is one live URL with no CORS setup needed. This is what deploys to
Cloud Run:

```bash
gcloud run deploy fitted \
  --source . \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars GCP_PROJECT_ID=fitted-project2,VERTEX_LOCATION=us-central1,GOOGLE_OAUTH_CLIENT_ID=<client-id>,GEMINI_API_KEY=<gemini-key>,GEMINI_MODEL=gemini-3.8-flash
```

(Values for `<client-id>` / `<gemini-key>` are the same ones in
`backend/.env` — see `backend/.env.example` for what each one is.)

One-time setup before the first deploy:
1. `gcloud config set project fitted-project2`
2. Make sure Firestore can be reached from the deployed service — the
   default Compute Engine service account Cloud Run uses usually
   already has this, but if Firestore calls 403 in the logs, grant it
   explicitly:
   ```bash
   gcloud projects add-iam-policy-binding fitted-project2 \
     --member="serviceAccount:$(gcloud projects describe fitted-project2 --format='value(projectNumber)')-compute@developer.gserviceaccount.com" \
     --role="roles/datastore.user"
   ```
3. Enable Vertex AI (needed for StyleScout's visual-similarity search)
   and grant the same service account the Vertex AI User role:
   ```bash
   gcloud services enable aiplatform.googleapis.com --project fitted-project2
   gcloud projects add-iam-policy-binding fitted-project2 \
     --member="serviceAccount:$(gcloud projects describe fitted-project2 --format='value(projectNumber)')-compute@developer.gserviceaccount.com" \
     --role="roles/aiplatform.user"
   ```
4. After the first deploy prints a `*.run.app` URL, add that exact URL
   to the OAuth Client's **Authorized JavaScript origins** in Google
   Cloud Console (Credentials → the Client ID → Authorized JavaScript
   origins → Add URI) — Google sign-in will fail on the live site
   until that's added, the same way `http://localhost:5173` had to be
   added for local dev.

`DockerContainer/Dockerfile` is kept from the Project 1 submission —
it builds an Apache-only image of just the static frontend, with no
backend, and is no longer how Fitted is actually deployed.

## AI Agent Architecture

Fitted's recommendation flow is a team of named agents coordinated by one
Orchestrator (`backend/agents/orchestrator.js`), plus two independent
agents with their own endpoints:

| Agent | Kind | What it does |
|---|---|---|
| **Memory** | code + Firestore | Before a run: recalls the user's last Style DNA and *lessons* from what critics flagged on earlier runs. After: saves the new Style DNA and updated lessons (`agents/memory.js`, `users/{uid}/agentMemory/profile`). |
| **StyleAnalyst** | Gemini | Turns photo analyses into a Style DNA profile, refining the remembered one instead of starting over. |
| **Planner** | Gemini + tools | Picks a strategy and **tool calls** (tool name + JSON arguments). Code runs the tools (`agents/tools.js`): `searchCatalog`, `splitBudget`, `recallMemory`. Their results become LookBuilder's shortlist and per-category price caps. |
| **LookBuilder** | Gemini | Drafts 3 looks from the shortlist, following the Planner's strategy and the remembered lessons, and fixing every issue from the previous round. |
| **Rule check** | code | `checkLookRules()` — budget math, real product ids, a complete outfit, the avoid list, duplicates. Never left to a model. |
| **Critic panel** | Gemini ×3, in parallel | `ColorCritic`, `OccasionCritic` (occasion/formality/weather) and `StyleFitCritic` review the same looks at the same time (`Promise.all`), each returning `pass`/`revise` with concrete fixes. |
| **Judge** | code | `judgeCritiques()` merges the panel (pass only if all pass, duplicate issues merged) and `applyRuleOverride()` forces `revise` if any hard rule failed — the model can never wave a rule violation through. |
| **Presenter** | Gemini | Writes a stylist's note for each final look. |
| **StyleScout** | embeddings + Gemini | *(own endpoint)* Ranks the catalog by visual similarity to a reference photo (Vertex AI multimodal embeddings), then Gemini curates. |
| **Find Similar Styles** | Gemini + web tool | *(own endpoint)* StyleReader → SearchPlanner → ShoppingSearch (Google Shopping via SerpApi) → Ranker. See below. |

### Google ADK version (`adk/`)

The same pipeline is also built with **Google's Agent Development Kit for
JavaScript** (`@google/adk`) in `adk/fitted_stylist/agent.js`, using ADK's
own classes:

| ADK class | Fitted agent |
|---|---|
| `SequentialAgent` | `FittedStylist` (root): StyleAnalyst → Planner → loop → Presenter |
| `LlmAgent` + `outputSchema` | StyleAnalyst (reads attached photos **and audio**), LookBuilder, the three critics |
| `LlmAgent` + `FunctionTool` | Planner calls `search_catalog` and `split_budget` (real function calling) |
| `LoopAgent` (`maxIterations: 3`) | `BuildCritiqueLoop`: LookBuilder → CriticPanel → Judge |
| `ParallelAgent` | `CriticPanel`: ColorCritic, OccasionCritic, StyleFitCritic |
| `beforeAgentCallback` | runs `backend/agents/lookRules.js` before the critics → `state.rule_check` |
| custom `BaseAgent` | `Judge` (code only) merges critiques, enforces hard rules, escalates on pass |

It reuses the backend's catalog and `lookRules.js`, so both versions enforce
the same rules. Run and deploy it with the ADK tools:

```bash
cd adk && npm install
echo "GEMINI_API_KEY=your-key" > fitted_stylist/.env   # git-ignored
npm run web        # ADK Dev UI at http://localhost:8000 (events, state, graph)
npm test           # offline test with a fake model: 2 rounds, then pass
npx adk deploy cloud_run . --service-name fitted-adk-agents --region us-central1 --with-ui
```

The Express backend keeps its own copy of the pipeline
(`backend/agents/orchestrator.js`) because it adds Firestore memory, the
live SSE trace and per-user saving; the ADK version is the one to open in
the ADK Dev UI and deploy as a standalone agent service.

### Design rules

- **The model judges taste; code decides facts.** Budget arithmetic,
  catalog validity and completeness are checked in code, and the Judge's
  rule override always has the final say.
- **Tools are chosen by the model and executed by code**, in the shape of
  function calling (name + JSON args). Unknown tools or bad arguments
  become trace entries, never crashes (`executeToolCalls`).
- **Optional steps degrade gracefully.** If the Planner, Presenter or
  memory is unavailable, the run continues (full catalog / no notes /
  empty memory) and the trace says so.
- **Everything is observable.** Every step is recorded in `result.steps`
  and streamed live (see below).

### Step by step: one look-generation run

1. The Fitting Room has the user's photo analyses and style request and
   calls `POST /api/looks/generate-stream` (or the non-streaming
   `POST /api/looks/generate`).
2. **Memory** loads the user's history: earlier Style DNA, lessons.
3. **StyleAnalyst** builds the Style DNA (one Gemini call).
4. **Planner** returns a strategy plus tool calls such as
   `searchCatalog({"category":"Tops","maxPrice":100})` and
   `splitBudget({"budget":200,"categories":["Tops","Bottoms"]})`; code runs
   them and builds the shortlist.
5. Loop, up to 3 rounds: **LookBuilder** drafts 3 looks → **rule check**
   → **Critic panel** (3 critics in parallel) → **Judge**. `pass` ends the
   loop; `revise` sends every issue back to LookBuilder.
6. **Presenter** adds a stylist's note to each look.
7. **Memory** saves the Style DNA and lessons (e.g. "Past looks went over
   budget — keep totals comfortably under it").
8. The look set (looks, critique, plan, per-round trace, steps) is saved
   to `users/{uid}/lookSets` and returned.

### Live agent trace

`POST /api/looks/generate-stream` sends Server-Sent Events while the
Orchestrator works: `step-start`, `step` (agent, action, details, time),
then `result`. The frontend reads them with `fetch()` + a stream reader
(`src/services/agentStream.js`, since `EventSource` can't POST or send an
auth header) and `AgentTracePanel.jsx` shows each agent working in real
time, then keeps the trace as "How these looks were made".

### Find Similar Styles

Button next to LookBuilder in the Fitting Room (`FindSimilarModal.jsx` →
`POST /api/similar-styles` → `backend/agents/similarStyles.js`). The user
picks up to 4 hearted pieces; the agent:

1. **StyleReader** (Gemini, multimodal) looks at each photo: item type,
   colors, materials, silhouette, style words, gender, a shopping query.
2. **SearchPlanner** (code) merges near-duplicate queries, adds the
   gender word and caps the run at 4 searches.
3. **ShoppingSearch** runs the queries on Google Shopping in parallel
   (`services/shoppingSearchService.js`, SerpApi, 6-hour cache).
4. **Ranker** (Gemini) scores each product 1–10 against the item it was
   searched for and explains the match; code keeps scores ≥ 6, max 6 per
   item, no duplicates, and only candidates from that item's own search.

Results show price, store, link, the reason and a heart (saves to My
Closet). Needs `SERPAPI_KEY` on the server; each user gets
`FIND_SIMILAR_DAILY_LIMIT` runs per day (default 3, counted in Firestore by
`services/usageLimits.js`).

### Visual workflow

```mermaid
flowchart TD
    FE["React Fitting Room"] -->|"POST /api/looks/generate-stream (SSE)"| MEMR["Memory: recall<br/>(code + Firestore)"]
    MEMR --> SA["StyleAnalyst<br/>(Gemini)"]
    SA --> PL["Planner<br/>(Gemini: strategy + tool calls)"]
    PL <-->|"searchCatalog · splitBudget · recallMemory"| TOOLS["Tools<br/>(code)"]
    PL -->|"shortlist + strategy"| LB

    subgraph LOOP ["Loop — up to 3 rounds"]
        LB["LookBuilder<br/>(Gemini)"] --> RULES["Rule check<br/>(code)"]
        RULES --> PANEL["Critic panel — in parallel<br/>ColorCritic · OccasionCritic · StyleFitCritic"]
        PANEL --> JUDGE["Judge + rule override<br/>(code, final say)"]
        JUDGE -->|"revise: issues"| LB
    end

    JUDGE -->|"pass"| PRES["Presenter<br/>(Gemini: stylist notes)"]
    PRES --> MEMS["Memory: save lessons"]
    MEMS --> FS[("Firestore: lookSets + agentMemory")]
    FS --> FE
    FE -. "each step streamed live" .- MEMR
```

### Visual similarity search: how StyleScout works

StyleScout (`backend/agents/styleScout.js`) is a separate flow from the
Orchestrator above, triggered by `POST /api/style-search` instead of
`POST /api/looks/generate`. It answers a different question — "find me
more things that look like *this*" — given a reference photo (an
Inspiration-page photo, a runway look, anything the user uploads), not a
spoken style request.

1. The reference photo is sent to **Vertex AI's multimodal embeddings**
   model (`services/embeddingsService.js`), which returns a vector —
   a list of numbers describing the image's visual features
   (silhouette, color, texture, pattern), not text labels.
2. The same model has already embedded every product photo in the
   catalog (`backend/data/products.js`), either lazily on first use or
   ahead of time via `npm run embed-products`
   (`scripts/precomputeProductEmbeddings.js`), which writes
   `backend/data/productEmbeddings.json` so the catalog isn't re-embedded
   on every request.
3. `rankByVisualSimilarity()` — pure code, no model call — ranks the
   catalog by cosine similarity to the reference photo's embedding and
   returns the top 5. This is the same "deterministic facts, model
   decides taste" split `lookRules.js` uses for LookCritic.
4. Those top 5 candidates (plus the user's Style DNA / style request,
   if available) are handed to **Gemini**, which curates: of the
   visually-closest items, which actually suit this person, with a
   one-sentence reason each. Pixel similarity alone doesn't know about
   budget, occasion, or personal taste — that's StyleScout's actual
   "agent" step.
5. The route returns both: the raw ranked candidates (with similarity
   scores) and Gemini's curated subset with explanations.

```mermaid
flowchart LR
    PHOTO["Reference photo"] -->|"multimodal embedding"| VERTEX["Vertex AI<br/>Multimodal Embeddings"]
    CATALOG[("Product catalog<br/>(10 items)")] -.->|"embedded once,<br/>cached"| VERTEX
    VERTEX -->|"query vector"| RANK["rankByVisualSimilarity()<br/>(code, cosine similarity)"]
    VERTEX -.->|"catalog vectors"| RANK
    RANK -->|"top 5 candidates"| SCOUT["StyleScout<br/>(Gemini call: curate + explain)"]
    SCOUT --> RESULT["Curated matches + reasons"]
```

### APIs and tools used to build this

- **Gemini API** (`@google/generative-ai` Node SDK) — every structured
  call: photo analysis, voice parsing, and all three implemented agents.
- **Vertex AI Multimodal Embeddings** (`multimodalembedding@001`, called
  directly via REST + `google-auth-library`) — turns a photo into a
  vector for StyleScout's visual-similarity search; see **Visual
  similarity search: how StyleScout works** above.
- **Vertex AI Virtual Try-On** (`virtual-try-on-001`, same REST +
  `google-auth-library` pattern) — generates one real composite image
  of the user wearing a selected product (`POST /api/try-on`,
  `backend/services/virtualTryOnService.js`). The model takes a person
  photo and a garment photo and returns ONE image following whatever
  pose is already in that photo -- it has no "angle" parameter, so
  there's no API that can generate a genuine second angle (or a real
  3D model) from one photo. The Fitting Room's Stage (TryOnPanel.jsx)
  is honest about that: it shows this one real image with a mouse-
  driven CSS tilt for presentation, not a fake rotation.
- **Gemini Image Generation** (`@google/generative-ai`, same SDK as the
  text agents, model id configurable via the `GEMINI_IMAGE_MODEL` env var)
  — `POST /api/try-on/imagine-angle` (`backend/services/imaginedAngleService.js`)
  sends the real try-on image plus a side- or back-view prompt to Gemini's
  image output mode (`generationConfig.responseModalities: ["Text", "Image"]`)
  and returns whatever image comes back. This is explicitly a *speculative*
  reimagining, not a real second photo -- see the Virtual Try-On entry just
  above for why no API can produce a genuine one. The Fitting Room labels
  every result from this endpoint "AI-Imagined" directly on the image for
  that reason.
- **Google Identity Services** — real "Sign in with Google" (ID token)
  plus a separate OAuth consent flow for Google Photos access.
- **Google Photos Picker API** — lets a signed-in user pick photos from
  their own Google Photos library without granting broad library access.
  Importing now lives on its own **Google Photos** tab
  (`GooglePhotosPage.jsx`) with its own import button and thumbnail grid;
  if the picker times out (most commonly because the signed-in Google
  account's photo library is empty), the real error from
  `useGooglePhotosPicker.js` is surfaced with plain-language guidance
  instead of a generic "try again" message.
- **Shopify Mock Shop (Storefront GraphQL API)** — a real, live external
  commerce API (`https://mock.shop/api`, no business account or API key
  required) that powers the standalone **Shop** page's catalog
  (`GET /api/shop/products`, `backend/services/mockShopService.js`).
  Kept separate from `data/products.js`, which the agent pipeline
  (LookBuilder/LookCritic/StyleScout) still validates against -- Mock
  Shop's own catalog is Shopify's generic demo store, not fashion items.
- **Firestore** (`@google-cloud/firestore`) — persistence for photo
  analyses, style requests, generated look sets, and saved looks.
- **Google Cloud Logging** (`@google-cloud/logging`) — structured logs
  from both the backend and (relayed through `POST /api/logs`) the
  frontend, in one shared log stream.
- **Google Analytics 4** — client-side via `react-ga4`, server-side via
  the GA4 Measurement Protocol (a direct HTTPS call, since GA4 has no
  server-side SDK).
- **Browser MediaRecorder API** — live voice recording in the browser.
- **Express** — the backend's routing and middleware.
- **Cloud Run** — single-container deployment (multi-stage Docker build
  serving both the built frontend and the API from one origin).


## Inspiration photo pipeline

The Inspiration pages (`frontend/inspiration.html`, plain HTML/CSS/JS) are
filled by scripts, so adding photos never means editing code:

| Step | Command | What it does |
|---|---|---|
| Groups & item types | `scripts/inspiration_groups.json` | The style/season pages and the item-type sections each page shows. |
| Find photos | `python3 scripts/fetch_inspiration_images.py` | Searches "*&lt;Style&gt; style &lt;item&gt; for women/men*" (Google Images via SerpApi with `SERPAPI_KEY`, else Brave/Openverse) and files results into `inspiration/<Group>/<Item>/<Gender>_x/`, logging each source in `_sources.json`. Tops up, never overwrites. |
| Remove backgrounds (optional) | `scripts/colab_remove_backgrounds.ipynb` (free GPU) or `python3 scripts/remove_backgrounds.py` | Person/product cut out onto Fitted's cream, 3:4. `prepare_cutout_upload.py` packs photos for Colab. |
| Publish | `python3 scripts/build_inspiration_photos.py` | Resizes into `frontend/public/images/inspiration/`, writes `js/inspirationPhotos.js` (ids, estimated prices, sources), orders hand-picked photos first then by relevance. Re-runs only process new photos. |
| Serve from Cloud Storage (optional) | `BUCKET=... bash scripts/upload_images_to_gcs.sh` | Moves the ~300 MB of photos out of deploys. |

Hearts on Inspiration tiles save to **My Closet** (localStorage, shared with
the React app; synced to Firestore at `users/{uid}/closet/main` for
signed-in users via `GET/PUT /api/closet`).

## Team ownership

The course requires each member's contributions to be visible in the repo.
Suggested ownership of the newest pieces — each owner should read their
files, be able to explain them, and make the follow-up commits themselves:

| Owner | Area | Files to start from |
|---|---|---|
| Marianna | Orchestrator, Planner + tools, architecture page | `backend/agents/orchestrator.js`, `agents/tools.js`, `frontend/architecture.html` |
| Alexandra | Find Similar Styles | `backend/agents/similarStyles.js`, `services/shoppingSearchService.js`, `src/components/FindSimilarModal.jsx` |
| Brent | Memory + My Closet sync | `backend/agents/memory.js`, `routes/closet.js`, `src/services/closetSync.js` |
| Nico | Critic panel, live trace, Inspiration pipeline | `judgeCritiques` in `orchestrator.js`, `routes/looks.js` (stream), `src/components/AgentTracePanel.jsx`, `scripts/` |

## Demo guide (screen recording)

1. **Architecture page** — hover the diagram boxes; each explains its agent.
2. **Inspiration** → open a style (e.g. Quiet Luxury), switch Women/Men,
   heart 3–4 pieces, open one to show the pop-up.
3. **Fitting Room** (signed in) → add photos and a style request →
   **Generate looks**. The *Agents at work* panel streams Memory →
   StyleAnalyst → Planner (tool calls visible) → LookBuilder → Critic panel
   → Judge → Presenter. If a look fails a rule you'll see a second round.
4. Expand **How these looks were made** and point at the Planner's tool
   calls and the critics' verdicts; show the stylist notes on the looks.
5. **Generate again** — the Memory step now shows a previous run and lessons.
6. **Find Similar Styles** → pick the hearted pieces → watch the four
   steps → show results and **How these were found**.
7. **My Looks** — saved Inspiration pieces and found products are there.

## What's Not Yet Built

- **Virtual Try-On behind Presenter** — `POST /api/try-on` generates a
  real image (Vertex AI Virtual Try-On) when the user clicks "Try It On";
  Presenter writes notes but doesn't yet decide to render a preview.
- **Native Gemini function calling** — the Planner returns tool calls as
  structured JSON that code executes (same shape, fully testable); moving
  to the API's native function-calling mode would let it see tool results
  and call again within one turn.
- **Real commerce catalog for the Fitting Room** — the Shop page uses
  Shopify's Mock Shop and Find Similar Styles searches Google Shopping, but
  LookBuilder still builds from the 16-product `backend/data/products.js`.
- **A vector index for StyleScout** — an in-memory cosine scan is fine for
  16 products; a real catalog would use Vertex AI Vector Search.
