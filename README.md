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
  --set-env-vars GCP_PROJECT_ID=fitted-project2,VERTEX_LOCATION=us-central1,GOOGLE_OAUTH_CLIENT_ID=<client-id>,GEMINI_API_KEY=<gemini-key>,GEMINI_MODEL=gemini-2.0-flash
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

Fitted's recommendation flow is built from six named agents, coordinated
by one Orchestrator, rather than a single unlabeled Gemini call:

- **Orchestrator** — the top-level agent. Decides what runs next and in
  what order; nothing else in the backend talks to Gemini or the rule
  checker directly.
- **StyleAnalyst** — summarizes a user's photo analyses into a "Style
  DNA" profile (colors, silhouettes, aesthetic, formality).
- **LookBuilder** — proposes complete outfit looks from the product
  catalog, using the Style DNA and the user's spoken style request.
- **LookCritic** — reviews each look against deterministic rules (budget,
  category completeness, avoid-words, duplicates) and its own judgment
  (style fit, weather, occasion).
- **Presenter** — *(planned, not yet implemented — see the TODO comment
  in `backend/agents/orchestrator.js`)* will write a stylist note for the
  winning look, generate a try-on preview image, and save the result.
- **StyleScout** — *(independent of the Orchestrator above)* given a
  reference photo, searches the product catalog by visual similarity
  (Vertex AI multimodal embeddings, not text tags) and has Gemini curate
  and explain the best matches. See **Visual similarity search: how
  StyleScout works** below.

### Implementation status (updated as the rework lands)

| Agent | Status today | Planned upgrade |
|---|---|---|
| Orchestrator | ✅ Implemented — hard-coded sequential + loop control flow | — |
| StyleAnalyst | ✅ Implemented as a single structured Gemini call | Real tool-calling: `getPhotoAnalyses(uid)`, `analyzeNewPhotos(uid)` |
| LookBuilder | ✅ Implemented as a single structured Gemini call (full catalog pasted into the prompt) | Real tool-calling: `searchCatalog(filters)`, `getProduct(id)` |
| LookCritic | ✅ Implemented as a single structured Gemini call + a code-level rule override that always has final say | Real tool-calling: `checkBudget(look, budget)`, `checkAvoidList(look, brief)` — kept as a hybrid, since the code-level check must never become optional |
| Presenter | ❌ Not yet implemented as an agent | The underlying rendering now exists as a real API endpoint (`POST /api/try-on`, `backend/services/virtualTryOnService.js` — Vertex AI's Virtual Try-On model), called directly by the frontend today; Presenter's planned job is deciding *when* to call it and writing a stylist note, not generating the image itself. Tools: `renderTryOn(photo, products)`, `saveLook(uid, look)` |
| StyleScout | ✅ Implemented — deterministic visual-similarity ranking (code) + one structured Gemini call to curate | Real tool-calling: `searchByImage(embedding)`, letting the model decide when a visual search is the right move instead of it always being a separate endpoint |

None of the implemented agents currently use Gemini's real function-calling
API — each is a single prompt-in/structured-JSON-out call, with the
*orchestration* (which step runs next) and the *rule-checking*
(`checkLookRules()`) both handled by plain application code rather than by
the model deciding to invoke a tool. That's the gap the "planned upgrade"
column above is closing.

### Is each component an API endpoint or an agent tool?

Determined per-component, since not everything in this pipeline is (or
should be) a callable agent tool:

| Component | Endpoint or tool? | Why |
|---|---|---|
| P1 — Photo Analysis | Tool (planned) for StyleAnalyst: `analyzeNewPhotos(uid)` | StyleAnalyst should decide when a photo needs (re-)analyzing, not the frontend |
| P2 — Photo Check | API endpoint | A synchronous UX gate right after upload, before any agent runs — nothing decides to invoke it |
| P3 — Virtual Try-On | API endpoint today (`POST /api/try-on`) | Real Vertex AI image generation, but called directly by the Fitting Room right now, not yet behind a Presenter agent decision — see the Implementation status table above |
| A1 — Voice Style Request | API endpoint | User-triggered, one-shot, no agent decision involved |
| A2 — Voice Refinement | API endpoint | Parses the follow-up into structured changes that feed the *next* Orchestrator loop iteration — the loop consumes its output, it isn't called mid-reasoning |
| StyleAnalyst | Agent | Reasons over a user's photo history to build a profile |
| LookBuilder | Agent | Reasons over the catalog + Style DNA + request to compose looks |
| LookCritic | Agent (hybrid) | Judges style fit beyond what code can check, but the code-level rule check runs unconditionally as a safety net regardless of whether the model also calls it as a tool |
| Presenter | Agent | Will decide when a look is ready to present and render |
| Orchestrator | Neither | It's the coordinator, invoked through one HTTP endpoint (`POST /api/looks/generate`) |
| StyleScout | Agent (hybrid) | Reasons over which visually-similar candidates fit, but the similarity ranking itself is a deterministic code step, same hybrid pattern as LookCritic |

### Step by step: how the agents interact

1. The frontend has already gathered a signed-in user's photo analyses
   (via Google Photos or local upload + Gemini) and a parsed voice style
   request, and calls `POST /api/looks/generate`.
2. The **Orchestrator** calls **StyleAnalyst** once with the photo
   analyses. StyleAnalyst returns a Style DNA profile (JSON matching
   `styleDnaSchema`).
3. The Orchestrator enters a loop, bounded at 3 iterations:
   1. **LookBuilder** is called with the Style DNA, the style request,
      and (after the first round) the previous round's critique. It
      returns a set of candidate looks built from real product IDs.
   2. Before LookCritic runs, plain code (`checkLookRules()`) checks
      each look against budget, category completeness, avoid-words,
      duplicates and unknown product IDs — the "before-agent callback,"
      deterministic and model-free.
   3. **LookCritic** is called with the Style DNA, the request, the
      looks, and those rule-check results. It returns a critique:
      `verdict: "pass" | "revise"` plus a list of issues.
   4. `applyRuleOverride()` — the "after-agent callback" — forces
      `verdict: "revise"` if any code-level rule failed, even if the
      model said "pass." This is the one guarantee the whole pipeline is
      built to prove: a hard rule violation can never be waved through,
      regardless of what the model claims.
   5. If the verdict is "pass," the loop ends early. Otherwise,
      LookBuilder's next prompt includes every issue from the critique,
      and the loop repeats (up to 3 rounds total).
4. *(Planned)* **Presenter** will take the final looks and critique,
   write a stylist note, generate a try-on preview image, and save the
   result. Until Presenter exists, the Orchestrator saves the result
   directly to Firestore itself.
5. The final result — looks, critique, and a full per-iteration agent
   trace — is returned to the frontend and rendered in the Results panel.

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

### Visual workflow

```mermaid
flowchart TD
    FE["React Frontend"] -->|"POST /api/looks/generate"| ORCH["Orchestrator"]
    ORCH --> SA["StyleAnalyst<br/>(Gemini call)"]
    SA -->|"Style DNA"| LB

    subgraph LOOP ["Loop — bounded at 3 iterations"]
        LB["LookBuilder<br/>(Gemini call)"] -->|"candidate looks"| RULES["checkLookRules()<br/>(code, before-agent callback)"]
        RULES -->|"ruleCheck results"| LC["LookCritic<br/>(Gemini call)"]
        LC -->|"critique: pass / revise"| OVERRIDE["applyRuleOverride()<br/>(code, after-agent callback)"]
        OVERRIDE -->|"revise: issues fed back"| LB
    end

    OVERRIDE -->|"pass"| PRES["Presenter<br/>(planned, not yet implemented)"]
    PRES -.->|"stylist note + try-on image"| FS[("Firestore: lookSets")]
    OVERRIDE -. "today: saved directly, no Presenter yet" .-> FS
    FS --> FE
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


## What's Not Yet Built

Most of what Project 1's README called "future Project 2 architecture"
is now real and described above. What's genuinely still missing:

- **Presenter agent** — not yet implemented (see the TODO comment in
  `backend/agents/orchestrator.js`). Until it exists, the Orchestrator
  saves the final look set to Firestore directly.
- **Real tool-calling** — StyleAnalyst, LookBuilder, and LookCritic are
  each a single structured Gemini call today, not Gemini's function-calling
  API. The planned tools for each are listed in the **Implementation
  status** table above.
- **Virtual Try-On behind a Presenter agent decision** — `POST /api/try-on`
  now generates a real image (Vertex AI's Virtual Try-On model), but it's
  called directly by the Fitting Room's "Try It On" button today, not yet
  decided-and-invoked by a Presenter agent as originally planned (see the
  Implementation status table above). Presenter's other planned job --
  writing a stylist's note for the winning look -- is also still open.
- **Real commerce catalog for the Fitting Room** — the standalone
  **Shop** page now pulls live from Shopify's Mock Shop (see **APIs and
  tools used to build this** above). `backend/data/products.js` (the
  Fitting Room's curated catalog, which the agent pipeline validates
  looks against) is still a static mock catalog on purpose -- the
  pipeline's rule checks and StyleScout's precomputed embeddings
  currently assume a small, stable, fashion-specific product set.
- **A real vector index for StyleScout** — at 16 mock products, an
  in-memory cosine-similarity scan (optionally warmed by
  `npm run embed-products`) is plenty fast; a larger real catalog would
  move the same embeddings into Vertex AI Vector Search instead of
  comparing every vector by hand on each request.
