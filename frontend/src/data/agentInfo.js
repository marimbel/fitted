/**
 * agentInfo.js
 *
 * What the agent-activity popups (AgentActivityToasts.jsx) say about each
 * agent: its name, what it is doing right now, and its purpose. Same
 * wording as the Architecture page and the Agent Architecture Guide.
 *
 *   kind  - "helper" (one Gemini call), "agent", "code" (no model) or
 *           "model" (a Vertex AI model call, not an agent)
 *   doing - finishes the sentence "Agent X is ..."
 */
export const AGENT_INFO = {
  VoiceParsing: {
    kind: "helper",
    doing: "transcribing your request",
    purpose: "Gemini listens to your recording and pulls out the occasion, budget, must-haves, things to avoid, formality and weather.",
  },
  TextRequestParsing: {
    kind: "helper",
    doing: "reading your typed request",
    purpose: "Turns what you typed into the same structured request a voice recording gives.",
  },
  PhotoAnalysis: {
    kind: "helper",
    doing: "describing your photo",
    purpose: "Describes each Google Photos import: what you're wearing, colors, silhouettes and style words.",
  },
  "Memory · recall": {
    kind: "code",
    doing: "loading what past runs taught us",
    purpose: "Brings back your last Style DNA and the lessons from earlier runs, so this one starts smarter.",
  },
  StyleAnalyst: {
    kind: "agent",
    doing: "building your Style DNA",
    purpose: "Reads your photos, your request and your memory, and writes one Style DNA: palette, silhouettes, style words, fit notes.",
  },
  Planner: {
    kind: "agent",
    doing: "choosing a strategy and calling tools",
    purpose: "Decides how to approach your request and calls tools: catalog search, budget split, memory recall.",
  },
  LookBuilder: {
    kind: "agent",
    doing: "drafting three looks",
    purpose: "Puts together three complete outfits from real products, fixing every issue the critics raised last round.",
  },
  CriticPanel: {
    kind: "agent",
    label: "Rule check + 3 critics",
    doing: "reviewing the looks",
    purpose: "Code checks five hard rules (budget, real products, complete outfit, your avoid list, no duplicates), then ColorCritic, OccasionCritic and StyleFitCritic review at the same time.",
  },
  Judge: {
    kind: "code",
    doing: "deciding: pass or revise",
    purpose: "A look passes only if every critic agrees and every hard rule passed; otherwise it goes back to LookBuilder (up to 3 rounds).",
  },
  Presenter: {
    kind: "agent",
    doing: "writing a stylist's note for each look",
    purpose: "Explains why each finished look suits you and how to wear it.",
  },
  "Memory · save": {
    kind: "code",
    doing: "saving lessons for next time",
    purpose: "Turns this run's failed rules into short lessons and saves them with your Style DNA.",
  },
  "Shop the Look": {
    kind: "agent",
    doing: "finding real products for this look",
    purpose: "Searches Google Shopping for every piece, keeps items within budget, and Gemini ranks the matches.",
  },
  "Find Similar Styles": {
    kind: "agent",
    doing: "finding products like the ones you hearted",
    purpose: "Gemini reads the pieces you hearted, searches online stores and keeps only the closest real matches.",
  },
  StyleScout: {
    kind: "agent",
    doing: "searching by how things look",
    purpose: "Vertex AI image embeddings rank the catalog by visual similarity, then Gemini picks the matches that suit you.",
  },
  ShopCurator: {
    kind: "agent",
    doing: "picking Shop items for you",
    purpose: "Builds a profile from your closet, LookBuilder answers and past requests, and Gemini ranks the catalog for you.",
  },
  ShopScout: {
    kind: "agent",
    doing: "searching real stores",
    purpose: "Runs Google Shopping searches; for Suggested for you, Gemini writes searches from your profile and two are picked at random.",
  },
  "Virtual Try-On": {
    kind: "model",
    doing: "drawing the piece on the photo",
    purpose: "Vertex AI's virtual try-on model, a single model call rather than an agent.",
  },
};
