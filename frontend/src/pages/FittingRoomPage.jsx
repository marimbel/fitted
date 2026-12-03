import { useCallback, useMemo, useRef, useState } from "react";
import PhotoUploader from "../components/PhotoUploader.jsx";
import PhotoStartCard from "../components/PhotoStartCard.jsx";
import GooglePhotosModal from "../components/GooglePhotosModal.jsx";
import TryOnSignInModal from "../components/TryOnSignInModal.jsx";
import { requestGuestTryOn } from "../services/guestTryOnService.js";
import { saveTryOnLook } from "../services/savedTryOnStore.js";
import { startAgent, finishAgent } from "../services/agentActivity.js";
import { AGENT_INFO } from "../data/agentInfo.js";
import SelectedProduct from "../components/SelectedProduct.jsx";
import TryOnPanel from "../components/TryOnPanel.jsx";
import CategoryFilter from "../components/CategoryFilter.jsx";
import ProductGrid from "../components/ProductGrid.jsx";
import GoogleSignInButton from "../components/GoogleSignInButton.jsx";
import StyleRequestRecorder from "../components/StyleRequestRecorder.jsx";
import LookResultsPanel from "../components/LookResultsPanel.jsx";
import AddStylesModal from "../components/AddStylesModal.jsx";
import ExploreStyleModal from "../components/ExploreStyleModal.jsx";
import LookBuilderModal from "../components/LookBuilderModal.jsx";
import FindSimilarModal from "../components/FindSimilarModal.jsx";
import AgentTracePanel from "../components/AgentTracePanel.jsx";
import ClosetTray from "../components/ClosetTray.jsx";
import { generateLooksLive } from "../services/agentStream.js";
import StyleScoutResultsPanel from "../components/StyleScoutResultsPanel.jsx";
import { NavLink } from "react-router-dom";
import { CATEGORIES, PRODUCTS } from "../data/products.js";
import { requestTryOn, requestImaginedAngle } from "../services/tryOnService.js";
import { requestTextStyleRequest, buildRequestFromPastSearches } from "../services/styleRequestService.js";
import { requestStyleScoutByArchetype } from "../services/styleScoutService.js";
import { savePreferences } from "../services/profileService.js";
import { useVoiceRecorder } from "../hooks/useVoiceRecorder.js";
import { trackEvent } from "../services/analytics.js";
import { logEvent, logError } from "../services/logger.js";
import { readHiddenIds, writeHiddenIds } from "../services/closetStorage.js";
import { searchKeywords, productMatches } from "../utils/styleSearch.js";
import { searchStores } from "../services/webShopService.js";
import { WebProductRow } from "../components/WebProductCard.jsx";

/**
 * FittingRoomPage.jsx
 *
 * The centerpiece of the App. Two things live here now:
 *
 *   1. The original Project 1 flow, restyled as one full-width "Stage"
 *      at the top of the page (TryOnPanel.jsx) instead of a two-column
 *      layout -- the uploaded photo and the real Virtual Try-On result
 *      both display there, with a product picker below it. The picker
 *      is a QUEUE, not a single pick: clicking "Select" (or dragging a
 *      card onto the Stage) adds/removes a product from
 *      `selectedProducts`, and "Try It On" chains one real Virtual
 *      Try-On call per queued item (see handleTryOn below), layering
 *      each result onto the last so more than one piece can be tried
 *      on at once.
 *   2. The Project 2 flow: sign in with Google, record a spoken style
 *      request, and (using photos imported from the separate Google
 *      Photos tab -- GooglePhotosPage.jsx) let the agent pipeline
 *      (backend/agents/orchestrator.js) recommend whole looks instead
 *      of one item at a time.
 *
 * Props (all Project 1 state, still lifted to App.jsx):
 *   photo, onPhotoSelected   - the uploaded photo
 *   selectedProducts         - the Stage's try-on queue (array of product
 *                              objects, not just one -- see above)
 *   onToggleSelectedProduct  - (product) => void, adds/removes a product
 *                              from the queue; App.jsx also keeps the
 *                              single cross-page `selectedProduct` pointer
 *                              (Shop/My Looks) in sync when this is called
 *   onRemoveSelectedProduct  - (product) => void, removes one queued item
 *                              (used by the remove button in the queue list)
 *   favoriteIds, onToggleFavorite - the user's saved products ("My Closet")
 *   photoAnalyses                 - photos imported from the Google
 *                                    Photos tab (GooglePhotosPage.jsx),
 *                                    each already analyzed by Gemini
 *   likedItems                    - everything in My Closet (any source)
 *   boards, onBoardsChange        - the user's named boards
 *   savedLooks, onSaveLook        - saved AI looks (Firestore), shared with My Looks
 *   onSetSelectedProducts         - (products) => void, replace the queue
 *                                    ("Try this look")
 *
 * "My Closet" (ClosetTray.jsx) sits right under the Stage, so saved
 * pieces, saved looks and boards can be tried on without leaving the page.
 *
 * There are now FOUR ways to arrive at a `styleRequest` for the agent
 * pipeline to generate looks from -- record your voice
 * (StyleRequestRecorder, bottom of the page), type it ("Add more
 * Styles" -> AddStylesModal.jsx), pick a style you're drawn to
 * ("Explore Your Style" -> ExploreStyleModal.jsx, a real StyleScout
 * call), or a pairwise preference quiz ("LookBuilder" ->
 * LookBuilderModal.jsx). All four end up calling the same
 * handleGenerateLooks below with the same shape of object -- the entry
 * point differs, the pipeline it feeds doesn't.
 */
export default function FittingRoomPage({
  photo,
  onPhotoSelected,
  selectedProducts,
  onToggleSelectedProduct,
  onRemoveSelectedProduct,
  favoriteIds,
  onToggleFavorite,
  likedItems = [],
  onToggleExternalItem,
  auth,
  photoAnalyses,
  onAnalysesAdded = () => {},
  boards = [],
  onBoardsChange = () => {},
  savedLooks = [],
  onSaveLook = async () => null,
  onSetSelectedProducts = () => {},
}) {
  const [activeCategory, setActiveCategory] = useState("All");

  // Pieces removed from the Fitting Room with the X on a card. Saved in
  // localStorage so they stay hidden after a reload; "Show them again"
  // brings them back. They stay in the Shop and in My Closet.
  const [hiddenIds, setHiddenIds] = useState(() => readHiddenIds());
  function hideFromFittingRoom(product) {
    const next = [...hiddenIds, product.id];
    setHiddenIds(next);
    writeHiddenIds(next);
  }
  function showHiddenAgain() {
    setHiddenIds([]);
    writeHiddenIds([]);
  }

  // useState for the try-on request's lifecycle: "idle" | "loading" | "done".
  const [tryOnStatus, setTryOnStatus] = useState("idle");
  const [tryOnResult, setTryOnResult] = useState(null);
  // Shown in the Stage's loading state while multiple queued items are
  // being layered on one at a time (see handleTryOn) -- null outside
  // of a multi-item chain, where the generic "Preparing your look..."
  // caption is enough.
  const [tryOnStepLabel, setTryOnStepLabel] = useState(null);

  // Which Stage view is active ("front" | "side" | "back"), and the
  // Gemini-imagined results for side/back (keyed by angle). Side/Back
  // are speculative -- see TryOnPanel.jsx and tryOnService.js's
  // requestImaginedAngle -- so they're kept completely separate from
  // tryOnResult above, which is the one REAL Vertex AI result.
  const [activeStageView, setActiveStageView] = useState("front");
  const [imaginedAngles, setImaginedAngles] = useState({});

  // --- Project 2: voice style request. `auth` itself is now a prop
  // (lifted up to App.jsx) so My Looks can read back what's saved
  // under the same signed-in account; `photoAnalyses` is a prop for
  // the same reason -- it's imported from the Google Photos tab, not
  // owned by this page. ---
  const recorder = useVoiceRecorder();
  // Popups: "Import from Google Photos" and the "Try it on" sign-in /
  // sample-model choice for shoppers who aren't signed in.
  const [isPhotosModalOpen, setIsPhotosModalOpen] = useState(false);
  const [isTryOnAuthOpen, setIsTryOnAuthOpen] = useState(false);
  // A sample model picked by a guest. While it is on the Stage, Try It On
  // uses the guest route (POST /api/try-on/guest) instead of the signed-in one.
  const [guestModel, setGuestModel] = useState(null);
  const guestTryOnPending = useRef(false);
  // The try-on result currently saved to Saved Looks (so the button can say "Saved").
  const [savedResultImage, setSavedResultImage] = useState(null);
  const [saveLookError, setSaveLookError] = useState(null);

  async function handleSaveTryOnLook() {
    if (!tryOnResult?.imageDataUrl) return;
    setSaveLookError(null);
    try {
      await saveTryOnLook({
        imageDataUrl: tryOnResult.imageDataUrl,
        products: tryOnResult.products || selectedProducts,
        modelLabel: guestModel && photo === guestModel.imageUrl ? guestModel.label : null,
      });
      setSavedResultImage(tryOnResult.imageDataUrl);
      trackEvent({ category: "Engagement", action: "Saved Try-On Look" });
    } catch {
      setSaveLookError("This browser blocked saving. Try downloading the image instead.");
    }
  }
  // Scroll target for the "Get AI Style Recommendations" section --
  // AddStylesModal.jsx closes itself and scrolls here after a
  // successful parse, so the user lands on the result (or the hint
  // explaining what's still needed) instead of wondering what
  // happened to the popup they just typed/spoke into.
  const aiRecommendationsRef = useRef(null);

  const [styleRequest, setStyleRequest] = useState(null);
  const [lookStatus, setLookStatus] = useState("idle"); // idle | loading | done | error
  // Live agent trace: finished steps + the one running now (AgentTracePanel).
  const [agentSteps, setAgentSteps] = useState([]);
  const [currentAgentStep, setCurrentAgentStep] = useState(null);
  const [lookResult, setLookResult] = useState(null);
  const [lookError, setLookError] = useState(null);

  // --- "Add more Styles" popup (AddStylesModal.jsx): a free-text search
  // term that filters the product grid client-side (works for anyone,
  // signed in or not), separate from styleRequest above -- the richer
  // structured object Gemini extracts, which only makes sense once the
  // user is signed in and has a photo to build looks from. Typing or
  // saying something in that popup can set BOTH at once. ---
  const [styleSearchTerm, setStyleSearchTerm] = useState("");
  // Real products for that search, from Google Shopping (ShopScout's
  // searchStores via POST /api/shop/search) -- shown above the rack, so
  // "Add more Styles" really adds styles instead of only filtering.
  const [storeSearch, setStoreSearch] = useState({ status: "idle", query: "", results: [], error: null });
  const storeResultsRef = useRef(null);
  const [isAddStylesOpen, setIsAddStylesOpen] = useState(false);

  // --- Explore Your Style (ExploreStyleModal.jsx): guided "by style" ->
  // real StyleScout agent call, or "by item" -> the existing category
  // filter. styleScout* mirrors the idle/loading/done/error shape every
  // other async call in this file uses (tryOnStatus, lookStatus, ...). ---
  const [isExploreStyleOpen, setIsExploreStyleOpen] = useState(false);
  const [styleScoutStatus, setStyleScoutStatus] = useState("idle");
  const [styleScoutResult, setStyleScoutResult] = useState(null);
  const [styleScoutError, setStyleScoutError] = useState(null);
  const [styleScoutArchetype, setStyleScoutArchetype] = useState(null);
  const exploreResultsRef = useRef(null);

  // --- LookBuilder (LookBuilderModal.jsx): the pairwise "which do you
  // prefer" quiz -- a second way into the same styleRequest /
  // handleGenerateLooks pipeline the voice/text/Explore-by-Style paths
  // already use, built from quiz picks instead of a Gemini parse. ---
  const [isLookBuilderOpen, setIsLookBuilderOpen] = useState(false);
  // --- Find Similar Styles (FindSimilarModal.jsx): the agent that finds
  // real products online like the pieces saved in My Closet.
  const [isFindSimilarOpen, setIsFindSimilarOpen] = useState(false);
  // What the last finished quiz learned ({ gender, style, season,
  // category, likedPhotos, ... }) -- shown as a one-line summary above
  // the AI recommendations so the result is visible even before the
  // user has signed in or imported a photo.
  const [lookBuilderResult, setLookBuilderResult] = useState(null);

  const { products: filteredProducts, searchMissed, keywords: searchWords } = useMemo(() => {
    const visible = PRODUCTS.filter((product) => !hiddenIds.includes(product.id));
    const byCategory = activeCategory === "All" ? visible : visible.filter((product) => product.category === activeCategory);
    // A typed or spoken request searches by its keywords (utils/styleSearch.js),
    // not the whole sentence. No match at all -> show everything, flagged
    // by searchMissed so the grid explains instead of going empty.
    const keywords = searchKeywords(styleSearchTerm);
    if (keywords.length === 0) return { products: byCategory, searchMissed: false, keywords };
    const matches = byCategory.filter((product) => productMatches(product, keywords));
    return matches.length > 0 ? { products: matches, searchMissed: false, keywords } : { products: byCategory, searchMissed: true, keywords };
  }, [activeCategory, styleSearchTerm, hiddenIds]);

  // Queuing/dequeuing a product clears whatever try-on result is
  // currently on the Stage -- otherwise it would keep showing a result
  // that no longer matches what's queued.
  function resetStageResult() {
    setTryOnStatus("idle");
    setTryOnResult(null);
    setActiveStageView("front");
    setImaginedAngles({});
  }

  function handleToggleProduct(product) {
    onToggleSelectedProduct(product);
    resetStageResult();
  }

  function handleRemoveProduct(product) {
    onRemoveSelectedProduct(product);
    resetStageResult();
  }

  // Dropping a ProductCard onto the Stage (see TryOnPanel.jsx's
  // onProductDrop) is an alternative to clicking "Select" -- the drag
  // payload is just the product id, so it's resolved back to a real
  // product object here before queuing it the same way a click would.
  // Closet pieces (ClosetTray) use the same payload, so look in both the
  // catalog and the closet.
  function handleProductDrop(productId) {
    const product = PRODUCTS.find((item) => item.id === productId) || likedItems.find((item) => item.id === productId);
    if (product) handleToggleProduct(product);
  }

  // "Try this look" in the closet: queue every piece of the look at once.
  function handleTryLook(products) {
    onSetSelectedProducts(products);
    resetStageResult();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Chains one real Virtual Try-On call per queued item: the first
  // call uses the uploaded photo, and each call after that uses the
  // PREVIOUS call's generated image as its "photo" input, so each
  // item layers onto whatever's already on screen instead of
  // overwriting it. Vertex AI's Virtual Try-On model only ever takes
  // one photo + one garment per call (see tryOnService.js) -- this is
  // how "try on more than one item" is built on top of that, at the
  // cost of one real, billed API call per item instead of one call total.
  // Not signed in: try the first queued piece on the chosen sample model.
  async function runGuestTryOn(model) {
    const product = selectedProducts[0];
    if (!product) return;
    setTryOnStatus("loading");
    setActiveStageView("front");
    setImaginedAngles({});
    setTryOnResult(null);
    setTryOnStepLabel(selectedProducts.length > 1 ? `Trying on ${product.name} (sign in to layer several pieces)…` : null);
    const result = await requestGuestTryOn({ modelId: model.id, product });
    setTryOnStepLabel(null);
    setTryOnResult({ ...result, products: [product] }); // only the first piece is used for guests
    setTryOnStatus("done");
    if (result.success) {
      trackEvent({ category: "API Request", action: "Called Virtual Try-On API", label: `Guest: ${product.name}` });
    }
  }

  function handlePickSampleModel(model) {
    setGuestModel(model);
    onPhotoSelected(model.imageUrl);
    setIsTryOnAuthOpen(false);
    // Picked from the Try It On popup with pieces queued: run it right away.
    if (guestTryOnPending.current && selectedProducts.length > 0) runGuestTryOn(model);
    guestTryOnPending.current = false;
  }

  async function handleTryOn() {
    if (selectedProducts.length === 0) return;

    if (!auth.isSignedIn) {
      if (guestModel && photo === guestModel.imageUrl) {
        runGuestTryOn(guestModel);
      } else {
        guestTryOnPending.current = true;
        setIsTryOnAuthOpen(true);
      }
      return;
    }

    setTryOnStatus("loading");
    setActiveStageView("front");
    setImaginedAngles({});
    setTryOnResult(null);

    let currentPhoto = photo;
    let finalResult = null;

    for (let i = 0; i < selectedProducts.length; i++) {
      const product = selectedProducts[i];
      setTryOnStepLabel(
        selectedProducts.length > 1
          ? `Adding ${product.name} (${i + 1} of ${selectedProducts.length})...`
          : null
      );
      try {
        // Deliberately awaited inside the loop, not run in parallel --
        // each call needs the PREVIOUS call's output image as its input.
        finalResult = await requestTryOn({ idToken: auth.idToken, photo: currentPhoto, product });
      } catch (err) {
        finalResult = { success: false, error: err.message };
      }
      if (!finalResult.success) break; // stop the chain; whatever layered before this stays on screen
      currentPhoto = finalResult.imageDataUrl;
    }

    setTryOnStepLabel(null);
    setTryOnResult(finalResult);
    setTryOnStatus("done");

    if (finalResult?.success) {
      trackEvent({
        category: "API Request",
        action: "Called Virtual Try-On API",
        label:
          selectedProducts.length > 1
            ? `${selectedProducts.length} items layered`
            : selectedProducts[0]?.name,
      });
    } else {
      logError("try_on_failed", new Error(finalResult?.error || "unknown error"));
    }
  }

  // Switching to Side/Back the first time (or after a failed attempt)
  // kicks off a new Gemini call; switching back to a view that's
  // already been imagined this round just redisplays the cached result
  // -- TryOnPanel.jsx doesn't need to know the difference, it just
  // calls this and waits for `imaginedAngles` to update.
  async function handleStageViewChange(view) {
    setActiveStageView(view);
    if (view === "front") return;

    const existing = imaginedAngles[view];
    if (existing && existing.status === "loading") return; // already in flight
    if (existing && existing.status === "done" && existing.success) return; // already have a real result, don't re-spend a call

    setImaginedAngles((current) => ({ ...current, [view]: { status: "loading" } }));
    const result = await requestImaginedAngle({
      idToken: auth.idToken,
      frontImageDataUrl: tryOnResult?.imageDataUrl,
      angle: view,
    });
    setImaginedAngles((current) => ({ ...current, [view]: { status: "done", ...result } }));
    if (result.success) {
      trackEvent({ category: "API Request", action: "Called Gemini Image Generation", label: `Imagined ${view} view` });
    } else {
      logError("imagine_angle_failed", new Error(result.error));
    }
  }

  // The pipeline streams steps named "Memory", "StyleAnalyst", "CriticPanel"...;
  // these turn them into the popup's agent name and sentence.
  const activePopup = useRef(null);
  function popupKey(event) {
    if (event.agent === "Memory") return /save/i.test(event.action) ? "Memory · save" : "Memory · recall";
    return event.agent;
  }
  function popupDoing(event) {
    const round = /round (\d+)/.exec(event.action || "");
    const base = AGENT_INFO[popupKey(event)]?.doing;
    return base && round && Number(round[1]) > 1 ? `${base} (round ${round[1]})` : base;
  }

  // "Recommend looks based on my past searches": merge the last few saved
  // requests into one and run the same agent pipeline with it.
  const [pastSearchStatus, setPastSearchStatus] = useState(null);
  async function handleRecommendFromPastSearches() {
    setPastSearchStatus("Loading your past searches…");
    try {
      const merged = await buildRequestFromPastSearches({ idToken: auth.idToken });
      if (!merged) {
        setPastSearchStatus("No past searches yet. Record or type a request first.");
        return;
      }
      setPastSearchStatus(null);
      setStyleRequest(merged);
      trackEvent({ category: "API Request", action: "Called Gemini API", label: "Looks From Past Searches" });
      handleGenerateLooks(merged);
    } catch (err) {
      setPastSearchStatus(err.message);
    }
  }

  async function handleGenerateLooks(requestOverride) {
    // `requestOverride` lets a style request that was JUST parsed (see
    // handleAddStylesSubmitted below) be used immediately, instead of
    // waiting for `setStyleRequest`'s state update to actually land on
    // the next render -- React doesn't apply it synchronously, so
    // reading the `styleRequest` state variable right after calling its
    // setter would still see the OLD value.
    const effectiveRequest = requestOverride || styleRequest;
    if (!photoAnalyses.length || !effectiveRequest) return;
    // This click is the clearest "Called Gemini API" moment in the
    // whole app — it kicks off the full StyleAnalyst -> loop(LookBuilder
    // <-> LookCritic) pipeline — so it's the headline example event
    // straight from the syllabus's own GA4 sample code.
    trackEvent({ category: "API Request", action: "Called Gemini API", label: "Generate Looks" });
    const startedAt = Date.now();
    try {
      setLookStatus("loading");
      setLookError(null);
      setAgentSteps([]);
      setCurrentAgentStep(null);
      // Streams each agent step as it happens (see services/agentStream.js).
      const result = await generateLooksLive({
        idToken: auth.idToken,
        photoAnalyses,
        styleRequest: effectiveRequest,
        onEvent: (event) => {
          if (event.type === "step-start") {
            setCurrentAgentStep({ agent: event.agent, action: event.action });
            // One agent-activity popup per step ("Agent StyleAnalyst is building your Style DNA").
            activePopup.current = startAgent(popupKey(event), { doing: popupDoing(event) });
          }
          if (event.type === "step") {
            setCurrentAgentStep(null);
            setAgentSteps((current) => [...current, event]);
            finishAgent(activePopup.current, { ok: !event.error });
            activePopup.current = null;
          }
        },
      });
      setCurrentAgentStep(null);
      setLookResult(result);
      setLookStatus("done");
      logEvent("looks_generated", {
        iterations: result?.critique?.iterations,
        verdict: result?.critique?.verdict,
        durationMs: Date.now() - startedAt,
      });
    } catch (err) {
      finishAgent(activePopup.current, { ok: false });
      activePopup.current = null;
      setLookError(err.message);
      setLookStatus("error");
      logError("looks_generate_failed", err);
    }
  }

  // Saving goes through App.jsx (onSaveLook) so the look shows up in My
  // Looks and in the closet below the Stage straight away. Returns the
  // saved look (or null) so LookResultsPanel can show "Saved".
  async function handleSaveLook(look) {
    try {
      return await onSaveLook(look);
    } catch (err) {
      logError("look_save_failed", err);
      return null;
    }
  }

  // Brings the "Get AI Style Recommendations" section into view and
  // closes the popup -- shared by both AddStylesModal paths below, so
  // the user always lands somewhere that explains what just happened
  // (a generated result, or the hint about what's still needed).
  function revealAiRecommendations() {
    setIsAddStylesOpen(false);
    aiRecommendationsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // AddStylesModal's "type it" path. The search term always filters the
  // product grid below (works whether or not the user is signed in --
  // see filteredProducts above); the real Gemini call only happens when
  // signed in, same gate as the voice path and "Generate Looks" itself.
  // Searches real stores for the request and scrolls the results into view.
  async function runStoreSearch(query) {
    const trimmed = (query || "").trim();
    if (!trimmed) return;
    setStoreSearch({ status: "loading", query: trimmed, results: [], error: null });
    setTimeout(() => storeResultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    try {
      const found = await searchStores({ idToken: auth.isSignedIn ? auth.idToken : null, query: trimmed });
      setStoreSearch({ status: "done", query: found.query, results: found.results, error: null });
      trackEvent({ category: "API Request", action: "Searched Real Stores", label: trimmed });
    } catch (err) {
      setStoreSearch({ status: "error", query: trimmed, results: [], error: err.message });
    }
  }

  function clearSearch() {
    setStyleSearchTerm("");
    setStoreSearch({ status: "idle", query: "", results: [], error: null });
  }

  async function handleAddStylesTextSubmit(text) {
    setStyleSearchTerm(text);
    runStoreSearch(text);

    if (!auth.isSignedIn) {
      setIsAddStylesOpen(false);
      return;
    }

    setIsAddStylesOpen(false);
    try {
      const parsed = await requestTextStyleRequest({ idToken: auth.idToken, text });
      setStyleRequest(parsed); // ready for "Generate Looks" further down
      trackEvent({ category: "API Request", action: "Called Gemini API", label: "Parsed Typed Style Request" });
    } catch (err) {
      logError("text_style_request_failed", err);
    }
  }

  // AddStylesModal's "say it" path -- StyleRequestRecorder (reused here
  // unmodified) already does the recording + Gemini parsing; this just
  // adds the same reveal/auto-generate behavior the text path gets,
  // instead of the bottom section's plain `setStyleRequest`.
  // The popup shares the page's recorder, so the mic's handleVoiceParsed
  // (above) already searches for the request -- the popup just closes.
  function handleAddStylesVoiceParsed(parsed) {
    if (parsed) setIsAddStylesOpen(false);
  }

  // ExploreStyleModal's "Explore by Style" path: the chosen archetype's
  // own Inspiration photo becomes StyleScout's reference image, so this
  // is a real agent call -- same backend agents/styleScout.js the rest
  // of the app uses, just reached from a different entry point.
  async function handlePickArchetype(archetype) {
    setIsExploreStyleOpen(false);
    setStyleScoutArchetype(archetype);
    setStyleScoutStatus("loading");
    setStyleScoutError(null);
    exploreResultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

    trackEvent({ category: "API Request", action: "Called Gemini API", label: `StyleScout: ${archetype.title}` });
    try {
      const result = await requestStyleScoutByArchetype({
        idToken: auth.idToken,
        archetypeImageUrl: archetype.img,
        styleRequest,
      });
      setStyleScoutResult(result);
      setStyleScoutStatus("done");
      logEvent("style_scout_run", { archetype: archetype.slug, matches: result?.curation?.curated?.length });
    } catch (err) {
      setStyleScoutError(err.message);
      setStyleScoutStatus("error");
      logError("style_scout_failed", err);
    }
  }

  // ExploreStyleModal's "Explore by Item" path -- no AI call needed,
  // just points the existing category filter/grid at the chosen
  // category and scrolls down to it.
  function handlePickItem(category) {
    setIsExploreStyleOpen(false);
    setActiveCategory(category);
    setStyleSearchTerm("");
    setTimeout(() => {
      document.querySelector(".fitting-room-shop")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 200);
  }

  // LookBuilderModal's quiz result: same "set the request, reveal the
  // section, auto-generate if a photo is already in" shape as
  // handleAddStylesVoiceParsed above -- the quiz is just a third way to
  // arrive at a styleRequest, not a separate feature with its own rules.
  function handleLookBuilderComplete(quizResult) {
    setIsLookBuilderOpen(false);
    setLookBuilderResult(quizResult);
    setStyleRequest(quizResult.styleRequest);
    setStyleSearchTerm("");
    // Point the product grid at the kind of piece they asked for, when
    // the catalog has a matching category (see lookBuilderTaxonomy.js).
    setActiveCategory(quizResult.catalogCategory || "All");
    revealAiRecommendations();

    if (auth.isSignedIn) {
      // Remember the answers on the user's Firestore profile
      // (users/{uid}.preferences). Not awaited and allowed to fail
      // quietly -- the quiz result is already on screen either way.
      savePreferences({
        idToken: auth.idToken,
        preferences: {
          gender: quizResult.gender,
          style: quizResult.style,
          season: quizResult.season,
          category: quizResult.category,
        },
      }).catch((err) => logError("preferences_save_failed", err));
    }

    if (photoAnalyses.length > 0) {
      handleGenerateLooks(quizResult.styleRequest);
    }
  }

  const canGenerateLooks = auth.isSignedIn && photoAnalyses.length > 0 && Boolean(styleRequest);

  // The round "Record your style request" mic. It sits above the Stage's
  // color swatches once there's a photo, and beside the queue before that.
  // A finished voice request (signed in or not) also searches real stores
  // and filters the rack, so speaking works like typing in "Add more Styles".
  const handleVoiceParsed = useCallback((parsed) => {
    setStyleRequest(parsed);
    if (!parsed) return;
    const words = parsed.rawTranscript || [parsed.occasion, ...(parsed.mustHaves || [])].filter(Boolean).join(" ");
    setStyleSearchTerm(words);
    runStoreSearch(words);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.idToken, auth.isSignedIn]);

  const recordControl = (
    <StyleRequestRecorder variant="mic" recorder={recorder} idToken={auth.isSignedIn ? auth.idToken : null} onParsed={handleVoiceParsed} />
  );

  return (
    <div>
      <div className="fitting-room-heading">
        <h1>Virtual Try-On</h1>
        <p>Find something you love. See how it fits your style.</p>
        <div className="fitting-room-heading-actions">
          <button type="button" className="btn-fitted btn-outline btn-rounded explore-style-trigger" onClick={() => setIsExploreStyleOpen(true)}>
            Explore Your Style
          </button>
          <button type="button" className="btn-fitted btn-outline btn-rounded explore-style-trigger" onClick={() => setIsLookBuilderOpen(true)}>
            LookBuilder
          </button>
          <button type="button" className="btn-fitted btn-outline btn-rounded explore-style-trigger" onClick={() => setIsFindSimilarOpen(true)}>
            Find Similar Styles
          </button>
        </div>
      </div>

      <FindSimilarModal
        isOpen={isFindSimilarOpen}
        onClose={() => setIsFindSimilarOpen(false)}
        likedItems={likedItems}
        auth={auth}
        savedIds={favoriteIds}
        onToggleSave={onToggleExternalItem}
      />

      <ExploreStyleModal
        isOpen={isExploreStyleOpen}
        onClose={() => setIsExploreStyleOpen(false)}
        onPickArchetype={handlePickArchetype}
        onPickItem={handlePickItem}
        isSignedIn={auth.isSignedIn}
      />

      <LookBuilderModal
        isOpen={isLookBuilderOpen}
        onClose={() => setIsLookBuilderOpen(false)}
        onComplete={handleLookBuilderComplete}
        idToken={auth.isSignedIn ? auth.idToken : null}
      />

      {/* The Stage (2/3 of the width) with the try-on queue beside it (1/3).
          TryOnPanel shows the uploaded photo and the real Virtual Try-On
          result; the round mic for a spoken style request sits above its
          color swatches. On small screens the queue drops below the Stage. */}
      <div className="fitting-room-stage-row">
        <div className="fitting-room-stage-col">
          <TryOnPanel
            photo={photo}
            status={tryOnStatus}
            result={tryOnResult}
            products={selectedProducts}
            stepLabel={tryOnStepLabel}
            imaginedAngles={imaginedAngles}
            activeView={activeStageView}
            onViewChange={handleStageViewChange}
            onProductDrop={handleProductDrop}
            uploadControl={
              <PhotoUploader photo={photo} onPhotoSelected={onPhotoSelected} onImportFromGooglePhotos={() => setIsPhotosModalOpen(true)} />
            }
            emptyState={
              <PhotoStartCard
                onPhotoSelected={onPhotoSelected}
                onOpenGooglePhotos={() => setIsPhotosModalOpen(true)}
                onUseSampleModel={auth.isSignedIn ? null : () => setIsTryOnAuthOpen(true)}
              />
            }
            recordControl={recordControl}
            resultActions={
              <>
                <button
                  type="button"
                  className="btn-fitted btn-dark btn-rounded"
                  onClick={handleSaveTryOnLook}
                  disabled={savedResultImage === tryOnResult?.imageDataUrl}
                >
                  {savedResultImage === tryOnResult?.imageDataUrl ? "✓ Saved to Saved Looks" : "Save to Saved Looks"}
                </button>
                {savedResultImage === tryOnResult?.imageDataUrl && (
                  <NavLink to="/saved-looks" className="try-on-result-link">
                    View Saved Looks →
                  </NavLink>
                )}
                {saveLookError && <span className="style-request-error">{saveLookError}</span>}
              </>
            }
          />
        </div>
        <div className="fitting-room-queue-col">
          {!auth.isSignedIn && (
            <div className="queue-signin-card">
              <p className="eyebrow">Sign in</p>
              <p className="queue-signin-text">Sign in with Google to try clothes on your own photo, record requests and save looks.</p>
              <GoogleSignInButton auth={auth} />
            </div>
          )}
          {!photo && <div className="queue-record-card">{recordControl}</div>}
          <SelectedProduct
            products={selectedProducts}
            hasPhoto={Boolean(photo)}
            isSignedIn={auth.isSignedIn}
            onTryOn={handleTryOn}
            onRemove={handleRemoveProduct}
            isGuestModel={Boolean(guestModel && photo === guestModel.imageUrl)}
          />
        </div>
      </div>

      <GooglePhotosModal
        isOpen={isPhotosModalOpen}
        onClose={() => setIsPhotosModalOpen(false)}
        auth={auth}
        photoAnalyses={photoAnalyses}
        onAnalysesAdded={onAnalysesAdded}
        onPhotoSelected={onPhotoSelected}
      />
      <TryOnSignInModal
        isOpen={isTryOnAuthOpen}
        onClose={() => {
          setIsTryOnAuthOpen(false);
          guestTryOnPending.current = false;
        }}
        auth={auth}
        onPickModel={handlePickSampleModel}
      />

      <div className="fitting-room-heading fitting-room-section-heading">
        <h2>Virtual Fitting Room</h2>
        <p>Your closet and the rack. Press "Try It On" or drag a piece onto the Stage; the X removes it from this page.</p>
      </div>

      <ClosetTray
        items={likedItems.filter((item) => !hiddenIds.includes(item.id))}
        savedLooks={savedLooks}
        isSignedIn={auth.isSignedIn}
        boards={boards}
        onBoardsChange={onBoardsChange}
        selectedIds={selectedProducts.map((product) => product.id)}
        onToggleItem={handleToggleProduct}
        onTryLook={handleTryLook}
        onRemoveItem={hideFromFittingRoom}
      />

      <div className="fitting-room-shop">
        <div className="fitting-room-shop-toolbar">
          <CategoryFilter categories={CATEGORIES} activeCategory={activeCategory} onChange={setActiveCategory} />
          <button type="button" className="btn-fitted btn-outline btn-sm add-styles-trigger" onClick={() => setIsAddStylesOpen(true)}>
            + Add more Styles
          </button>
        </div>

        {storeSearch.status !== "idle" && (
          <section className="store-results" ref={storeResultsRef}>
            <div className="shop-panel-head">
              <div>
                <p className="eyebrow">From real stores · Google Shopping</p>
                <h3 className="shop-panel-title">“{storeSearch.query}”</h3>
              </div>
              <button type="button" className="style-search-clear" onClick={clearSearch}>
                Clear search
              </button>
            </div>
            {storeSearch.status === "loading" && (
              <p className="style-request-status">
                <span className="try-on-spinner" aria-hidden="true"></span> Searching real stores…
              </p>
            )}
            {storeSearch.status === "error" && <p className="style-request-error">{storeSearch.error}</p>}
            {storeSearch.status === "done" && storeSearch.results.length === 0 && (
              <p className="style-request-status">No products found online for that. Try different words.</p>
            )}
            {storeSearch.status === "done" && storeSearch.results.length > 0 && (
              <WebProductRow
                results={storeSearch.results}
                source="Add more Styles"
                savedIds={favoriteIds}
                selectedIds={selectedProducts.map((product) => product.id)}
                onToggleSave={onToggleExternalItem}
                onTryOn={handleToggleProduct}
              />
            )}
          </section>
        )}

        {styleSearchTerm && searchWords.length > 0 && (
          <p className="style-search-active-term">
            {searchMissed
              ? `Nothing on Fitted's rack matches "${searchWords.join(" ")}", so the rack shows everything.`
              : `The rack below is filtered to "${searchWords.join(" ")}"`}{" "}
            —{" "}
            <button type="button" className="style-search-clear" onClick={clearSearch}>
              clear
            </button>
          </p>
        )}

        {hiddenIds.length > 0 && (
          <p className="style-search-active-term">
            {hiddenIds.length} piece{hiddenIds.length === 1 ? "" : "s"} removed from the Fitting Room —{" "}
            <button type="button" className="style-search-clear" onClick={showHiddenAgain}>
              show them again
            </button>
          </p>
        )}

        <ProductGrid
          products={filteredProducts}
          selectedProductIds={selectedProducts.map((product) => product.id)}
          favoriteIds={favoriteIds}
          onSelectProduct={handleToggleProduct}
          onToggleFavorite={onToggleFavorite}
          onRemoveProduct={hideFromFittingRoom}
          emptyMessageTitle="No products in this category yet."
          emptyMessageBody="Try selecting a different filter above, or a different search term."
        />
      </div>

      {/* Always rendered (StyleScoutResultsPanel returns null itself while
          status is "idle") rather than conditionally mounted here, so
          exploreResultsRef is already attached to a real DOM node the
          moment handlePickArchetype calls scrollIntoView on it -- a
          conditional wrapper here would mean the section (and the ref)
          didn't exist yet on that same render. */}
      <section className="explore-style-results" ref={exploreResultsRef}>
        <StyleScoutResultsPanel
          status={styleScoutStatus}
          result={styleScoutResult}
          error={styleScoutError}
          archetype={styleScoutArchetype}
          selectedProductIds={selectedProducts.map((product) => product.id)}
          favoriteIds={favoriteIds}
          onSelectProduct={handleToggleProduct}
          onToggleFavorite={onToggleFavorite}
        />
      </section>

      <AddStylesModal
        isOpen={isAddStylesOpen}
        onClose={() => setIsAddStylesOpen(false)}
        onTextSubmit={handleAddStylesTextSubmit}
        recorder={recorder}
        idToken={auth.isSignedIn ? auth.idToken : null}
        isSignedIn={auth.isSignedIn}
        onVoiceParsed={handleAddStylesVoiceParsed}
      />

      {/* Project 2: AI style recommendations, built on top of the Project 1
          layout above rather than replacing it. */}
      <section className="ai-recommendations" ref={aiRecommendationsRef}>
        <div className="fitting-room-heading">
          <h2 className="h4">Get AI Style Recommendations</h2>
          <p>Sign in, bring in a photo, tell us what you're after — the agent pipeline does the rest.</p>
        </div>

        {lookBuilderResult && (
          <div className="lookbuilder-summary">
            <div className="lookbuilder-summary-thumbs">
              {lookBuilderResult.likedPhotos.map((likedPhoto) => (
                <img key={likedPhoto.id} src={likedPhoto.src} alt="" />
              ))}
            </div>
            <span>
              <strong>Your LookBuilder style:</strong> {lookBuilderResult.style} · {lookBuilderResult.gender} ·{" "}
              {lookBuilderResult.season}
              {lookBuilderResult.category ? ` · ${lookBuilderResult.category}` : ""}
            </span>
          </div>
        )}

        <div className="ai-recommendations-grid">
          <div className="ai-recommendations-controls">
            <GoogleSignInButton auth={auth} />

            {/* The voice recorder now lives above the Stage (the round mic);
                this just shows what it understood. */}
            {auth.isSignedIn &&
              (styleRequest ? (
                <p className="style-request-status">
                  <strong>Your request:</strong> "{styleRequest.rawTranscript || styleRequest.occasion}"
                </p>
              ) : (
                <p className="style-request-status">Use the mic above the Stage (Record your style request) or LookBuilder to say what you're after.</p>
              ))}

            {auth.isSignedIn && (
              <button
                type="button"
                className="btn-fitted btn-dark w-100 mt-2"
                onClick={() => handleGenerateLooks()}
                disabled={!canGenerateLooks || lookStatus === "loading"}
              >
                Generate Looks
              </button>
            )}

            {auth.isSignedIn && (
              <button
                type="button"
                className="btn-fitted btn-outline w-100 mt-2"
                onClick={handleRecommendFromPastSearches}
                disabled={photoAnalyses.length === 0 || lookStatus === "loading"}
              >
                Recommend looks based on my past searches
              </button>
            )}
            {pastSearchStatus && <p className="style-request-status">{pastSearchStatus}</p>}

            {auth.isSignedIn && !canGenerateLooks && (
              <p className="style-request-status">
                Import at least one photo from Google Photos and record a style request (or use your past searches) to generate looks.
              </p>
            )}

            <div className="agent-note">
              <p className="eyebrow">How your looks are made</p>
              <p>
                <strong>StyleAnalyst</strong> builds your Style DNA from your photos, your request and what it remembers. The Planner,
                LookBuilder, three critics and the Judge then turn it into three checked looks, and Shop the Look finds real products.
              </p>
            </div>

            {lookResult?.styleDna && (
              <div className="style-dna-card">
                <p className="eyebrow">Your Style DNA · built by StyleAnalyst</p>
                {lookResult.styleDna.styleKeywords?.length > 0 && (
                  <p>
                    <strong>Style:</strong> {lookResult.styleDna.styleKeywords.join(", ")}
                  </p>
                )}
                {lookResult.styleDna.preferredColors?.length > 0 && (
                  <p>
                    <strong>Colors:</strong> {lookResult.styleDna.preferredColors.join(", ")}
                  </p>
                )}
                {lookResult.styleDna.formalityRange && (
                  <p>
                    <strong>Formality:</strong> {lookResult.styleDna.formalityRange.min}–{lookResult.styleDna.formalityRange.max} of 5
                  </p>
                )}
                {lookResult.styleDna.notes && <p className="style-dna-notes">{lookResult.styleDna.notes}</p>}
              </div>
            )}
          </div>

          <div className="ai-recommendations-results">
            <AgentTracePanel steps={agentSteps} current={currentAgentStep} live={lookStatus === "loading"} />
            <LookResultsPanel
              status={lookStatus}
              result={lookResult}
              error={lookError}
              onSaveLook={handleSaveLook}
              boards={boards}
              onBoardsChange={onBoardsChange}
              onTryLook={handleTryLook}
              shop={auth.isSignedIn ? { idToken: auth.idToken, styleRequest, savedIds: favoriteIds, onToggleSave: onToggleExternalItem } : null}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
