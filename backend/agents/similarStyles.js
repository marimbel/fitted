/**
 * agents/similarStyles.js
 *
 * Find Similar Styles -- takes the items a user hearted (from Inspiration
 * or the catalog) and finds real, buyable products like them online.
 *
 * Four steps, each recorded in `trace` so the app can show the agent's
 * reasoning (and so a demo can explain exactly what happened):
 *
 *   1. StyleReader  (Gemini, multimodal) -- looks at each liked photo and
 *      describes the item: type, colors, materials, silhouette, style
 *      words, who it's for, and a shopping search phrase.
 *   2. SearchPlanner (code)              -- turns those into at most
 *      MAX_SEARCHES distinct queries (dedupes near-identical items, adds
 *      the gender word) so we don't waste the shopping API's quota.
 *   3. ShoppingSearch (tool)             -- runs the queries on Google
 *      Shopping in parallel (services/shoppingSearchService.js).
 *   4. Ranker (Gemini)                   -- compares every candidate with
 *      the liked item it was searched for, scores closeness 1-10 and
 *      explains the match. Code then enforces the hard rules: a minimum
 *      score, real link + image, no duplicates, MAX_PER_ITEM per item.
 *
 * Same split as the rest of the pipeline: the model judges taste, code
 * decides the facts and limits. `deps` lets tests swap in fakes for every
 * external call (see tests/similarStyles.test.js).
 */
import { generateStructured } from "../services/geminiService.js";
import { searchGoogleShopping } from "../services/shoppingSearchService.js";
import { likedItemProfileSchema, similarRankingSchema } from "./schemas.js";

export const MAX_LIKED = 6;
export const MAX_SEARCHES = 4;
export const MAX_PER_ITEM = 6;
export const MIN_SCORE = 6;

/** Download a liked photo for Gemini to look at; null if it can't be fetched. */
export async function fetchImageAsBase64(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) return null;
    const mimeType = (response.headers.get("content-type") || "image/jpeg").split(";")[0];
    if (!mimeType.startsWith("image/")) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > 6 * 1024 * 1024) return null;
    return { data: buffer.toString("base64"), mimeType };
  } catch {
    return null;
  }
}

/**
 * Step 2 (pure code, unit-tested): one query per liked item, gender word
 * included, near-duplicates merged, capped at MAX_SEARCHES. Each plan
 * entry remembers which liked items it serves.
 */
export function planSearches(profiles, maxSearches = MAX_SEARCHES) {
  const plans = [];
  for (const profile of profiles) {
    let query = (profile.searchQuery || `${profile.colors?.[0] || ""} ${profile.itemType}`).trim();
    const genderWord = profile.gender === "men" ? "men's" : profile.gender === "women" ? "women's" : "";
    if (genderWord && !/\b(men|women)('?s)?\b/i.test(query)) query = `${genderWord} ${query}`;
    const key = query.toLowerCase().replace(/[^a-z0-9 ]/g, "").split(" ").filter(Boolean).sort().join(" ");
    const existing = plans.find((p) => p.key === key);
    if (existing) {
      existing.forItems.push(profile.index);
    } else if (plans.length < maxSearches) {
      plans.push({ key, query, forItems: [profile.index] });
    }
  }
  return plans.map(({ query, forItems }) => ({ query, forItems }));
}

/**
 * Step 4's rule check (pure code, unit-tested): keep confident matches with
 * a real candidate, best score first, no product twice, MAX_PER_ITEM each.
 */
export function applyMatchRules(matches, candidatesById, { minScore = MIN_SCORE, maxPerItem = MAX_PER_ITEM } = {}) {
  const used = new Set();
  const byItem = new Map();
  [...matches]
    .sort((a, b) => b.score - a.score)
    .forEach((m) => {
      const product = candidatesById.get(m.candidateId);
      if (!product || m.score < minScore || used.has(m.candidateId)) return;
      const list = byItem.get(m.forItem) || [];
      if (list.length >= maxPerItem) return;
      used.add(m.candidateId);
      list.push({ ...product, score: m.score, reason: m.reason });
      byItem.set(m.forItem, list);
    });
  return byItem;
}

export async function runFindSimilar({ likedItems, uid }, deps = {}) {
  const {
    generate = generateStructured,
    searchShopping = searchGoogleShopping,
    fetchImage = fetchImageAsBase64,
    now = () => Date.now(),
  } = deps;
  const trace = [];
  const step = async (agent, action, fn) => {
    const startedAt = now();
    try {
      const { result, detail } = await fn();
      trace.push({ agent, action, detail, ms: now() - startedAt, status: "ok" });
      return result;
    } catch (err) {
      trace.push({ agent, action, detail: err.message, ms: now() - startedAt, status: "error" });
      throw err;
    }
  };

  const items = likedItems.slice(0, MAX_LIKED).map((item, index) => ({ ...item, index }));

  // 1. StyleReader -- describe every liked item from its photo.
  const profiles = await step("StyleReader", "Read each liked item's photo", async () => {
    const images = await Promise.all(items.map((item) => (item.image ? fetchImage(item.image) : null)));
    const parts = [
      {
        text:
          "You are a fashion buyer. For each numbered item below, describe the garment or accessory a shopper " +
          "would search for: itemType (e.g. 'wide-leg trousers'), main colors, materials, silhouette, 2-4 style " +
          "words, who it's for (women/men/unisex), and a short Google Shopping searchQuery (4-8 words) that would " +
          "find very similar products. If a photo shows a whole outfit, focus on the item named in its label.",
      },
    ];
    items.forEach((item, i) => {
      parts.push({ text: `Item ${item.index}: ${item.name || ""} (${item.category || "clothing"})` });
      if (images[i]) parts.push({ inlineData: images[i] });
    });
    const out = await generate(parts, likedItemProfileSchema, { label: "FindSimilar.StyleReader", uid });
    const valid = (out.items || []).filter((p) => items.some((it) => it.index === p.index));
    return {
      result: valid,
      detail: valid.map((p) => `#${p.index}: ${p.colors.slice(0, 2).join("/")} ${p.itemType} (${p.styleWords.slice(0, 3).join(", ")})`),
    };
  });

  // 2. SearchPlanner -- distinct, gender-aware queries within the budget.
  const plans = await step("SearchPlanner", "Plan shopping searches", async () => {
    const result = planSearches(profiles);
    return { result, detail: result.map((p) => `"${p.query}" for item ${p.forItems.join(", ")}`) };
  });

  // 3. ShoppingSearch -- all queries at once; one failure doesn't sink the rest.
  const searches = await step("ShoppingSearch", "Search Google Shopping", async () => {
    const settled = await Promise.allSettled(plans.map((p) => searchShopping(p.query)));
    const result = plans.map((plan, i) => ({
      ...plan,
      results: settled[i].status === "fulfilled" ? settled[i].value.results : [],
      error: settled[i].status === "rejected" ? settled[i].reason.message : null,
    }));
    if (result.every((r) => r.error)) throw new Error(result[0]?.error || "No searches ran");
    return {
      result,
      detail: result.map((r) => (r.error ? `"${r.query}": failed (${r.error})` : `"${r.query}": ${r.results.length} products`)),
    };
  });

  // Every candidate gets an id unique across searches, remembering its query.
  const candidates = [];
  searches.forEach((search, s) =>
    search.results.forEach((product) => candidates.push({ ...product, id: `s${s}-${product.id}`, searchIndex: s }))
  );
  const candidatesById = new Map(candidates.map((c) => [c.id, c]));

  // 4. Ranker -- Gemini scores closeness; code enforces the rules.
  const ranking = await step("Ranker", "Score and explain the closest matches", async () => {
    if (candidates.length === 0) {
      return { result: { byItem: new Map(), summary: "No products came back from the search." }, detail: ["no candidates"] };
    }
    const brief = profiles.map((p) => ({
      item: p.index, type: p.itemType, colors: p.colors, materials: p.materials || [], silhouette: p.silhouette, style: p.styleWords,
    }));
    const list = searches.flatMap((search, s) =>
      search.results.map((r) => ({ id: `s${s}-${r.id}`, forItems: search.forItems, title: r.title, price: r.price, store: r.store }))
    );
    const out = await generate(
      [
        {
          text:
            "Match real products to the liked items they were searched for. Liked items:\n" +
            JSON.stringify(brief) +
            "\nCandidates (only match a candidate to an item listed in its forItems):\n" +
            JSON.stringify(list) +
            "\nFor each good match give forItem, candidateId, a closeness score 1-10 (10 = nearly identical " +
            "type, color and silhouette) and a one-sentence reason a shopper would find useful. Skip poor matches. " +
            "Also write a one-sentence summary of the user's taste across the liked items.",
        },
      ],
      similarRankingSchema,
      { label: "FindSimilar.Ranker", uid }
    );
    const allowed = (out.matches || []).filter((m) => {
      const c = candidatesById.get(m.candidateId);
      return c && searches[c.searchIndex].forItems.includes(m.forItem);
    });
    const byItem = applyMatchRules(allowed, candidatesById);
    const kept = [...byItem.values()].reduce((n, l) => n + l.length, 0);
    return {
      result: { byItem, summary: out.summary || "" },
      detail: [`${allowed.length} proposed, ${kept} kept (score >= ${MIN_SCORE}, max ${MAX_PER_ITEM} per item, no duplicates)`],
    };
  });

  const groups = items.map((item) => {
    const profile = profiles.find((p) => p.index === item.index);
    return {
      likedItem: { id: item.id, name: item.name, image: item.image, category: item.category },
      description: profile ? `${profile.colors.slice(0, 2).join(" and ")} ${profile.itemType}` : "",
      matches: (ranking.byItem.get(item.index) || []).map(({ searchIndex, ...rest }) => rest),
    };
  });

  return { groups, summary: ranking.summary, searchesUsed: plans.length, trace };
}
