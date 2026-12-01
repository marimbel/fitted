/**
 * agents/schemas.js
 *
 * Structured-output schemas enforced on Gemini's responses within the
 * agent pipeline. Defining these explicitly (rather than hoping the
 * model returns well-formed JSON) is what makes LookCritic's output
 * reliable enough for afterAgentCallback to act on programmatically —
 * passed as generationConfig.responseSchema (see services/geminiService.js),
 * which makes the Gemini API itself refuse to return anything that
 * doesn't match this shape.
 */
import { SchemaType } from "@google/generative-ai";

// StyleAnalyst's output: a short summary of the user's style, built from
// one or more photoAnalyses.
export const styleDnaSchema = {
  type: SchemaType.OBJECT,
  properties: {
    styleKeywords: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
    preferredColors: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
    formalityRange: {
      type: SchemaType.OBJECT,
      properties: {
        min: { type: SchemaType.NUMBER },
        max: { type: SchemaType.NUMBER },
      },
      required: ["min", "max"],
    },
    notes: { type: SchemaType.STRING },
  },
  required: ["styleKeywords", "preferredColors", "formalityRange", "notes"],
};

// Gemini's read of one uploaded/picked outfit photo.
export const photoAnalysisSchema = {
  type: SchemaType.OBJECT,
  properties: {
    garments: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
    colors: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
    formality: { type: SchemaType.NUMBER, description: "1 (very casual) to 5 (very formal)" },
    styleKeywords: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
    notes: { type: SchemaType.STRING },
  },
  required: ["garments", "colors", "formality", "styleKeywords", "notes"],
};

// Gemini's structured read of a recorded voice request.
export const styleRequestSchema = {
  type: SchemaType.OBJECT,
  properties: {
    rawTranscript: { type: SchemaType.STRING },
    occasion: { type: SchemaType.STRING },
    budget: { type: SchemaType.NUMBER, description: "Total budget in USD, 0 if not mentioned" },
    mustHaves: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
    avoid: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
    formality: { type: SchemaType.NUMBER, description: "1 (very casual) to 5 (very formal)" },
    weather: { type: SchemaType.STRING },
  },
  required: ["rawTranscript", "occasion", "budget", "mustHaves", "avoid", "formality", "weather"],
};

// LookBuilder's output: a small set of candidate looks built from product
// ids in the catalog (backend/data/products.js).
export const lookSetSchema = {
  type: SchemaType.OBJECT,
  properties: {
    looks: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          name: { type: SchemaType.STRING },
          productIds: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
          reasoning: { type: SchemaType.STRING },
        },
        required: ["name", "productIds", "reasoning"],
      },
    },
  },
  required: ["looks"],
};

// LookCritic's output — exact shape from the proposal review response.
export const critiqueSchema = {
  type: SchemaType.OBJECT,
  properties: {
    verdict: { type: SchemaType.STRING, enum: ["pass", "revise"] },
    issues: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          lookIndex: { type: SchemaType.NUMBER },
          rule: {
            type: SchemaType.STRING,
            enum: ["budget", "formality", "weather", "avoid", "category", "styleFit", "duplicate", "unknownProduct", "color", "occasion"],
          },
          problem: { type: SchemaType.STRING },
          fix: { type: SchemaType.STRING },
        },
        required: ["lookIndex", "rule", "problem", "fix"],
      },
    },
    summary: { type: SchemaType.STRING },
  },
  required: ["verdict", "issues", "summary"],
};

// StyleScout's output: given a shortlist of visually-similar catalog
// products (ranked by cosineSimilarity -- plain code, not the model),
// the model's job is the *curation* layer on top -- deciding which of
// those pixel-similar matches actually suit this person's taste and
// explaining why in plain language, not re-measuring similarity itself.
export const styleMatchSchema = {
  type: SchemaType.OBJECT,
  properties: {
    curated: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          productId: { type: SchemaType.STRING },
          reason: { type: SchemaType.STRING },
        },
        required: ["productId", "reason"],
      },
    },
    summary: { type: SchemaType.STRING },
  },
  required: ["curated", "summary"],
};

/**
 * Find Similar Styles -- StyleReader step: what each liked item IS, in
 * words a shopping search understands (agents/similarStyles.js).
 */
export const likedItemProfileSchema = {
  type: SchemaType.OBJECT,
  properties: {
    items: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          index: { type: SchemaType.INTEGER },
          itemType: { type: SchemaType.STRING },
          colors: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
          materials: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
          silhouette: { type: SchemaType.STRING },
          styleWords: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
          gender: { type: SchemaType.STRING, enum: ["women", "men", "unisex"] },
          searchQuery: { type: SchemaType.STRING },
        },
        required: ["index", "itemType", "colors", "silhouette", "styleWords", "gender", "searchQuery"],
      },
    },
  },
  required: ["items"],
};

/**
 * Find Similar Styles -- Ranker step: which real products match which
 * liked item, how closely (1-10) and why.
 */
export const similarRankingSchema = {
  type: SchemaType.OBJECT,
  properties: {
    matches: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          forItem: { type: SchemaType.INTEGER },
          candidateId: { type: SchemaType.STRING },
          score: { type: SchemaType.INTEGER },
          reason: { type: SchemaType.STRING },
        },
        required: ["forItem", "candidateId", "score", "reason"],
      },
    },
    summary: { type: SchemaType.STRING },
  },
  required: ["matches", "summary"],
};

/**
 * Planner: the strategy for this request plus the tools to call (name +
 * JSON-string args, the same shape as function calling). Executed by
 * agents/tools.js.
 */
export const planSchema = {
  type: SchemaType.OBJECT,
  properties: {
    goal: { type: SchemaType.STRING },
    strategy: { type: SchemaType.STRING, description: "2-3 sentences LookBuilder should follow" },
    toolCalls: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          tool: { type: SchemaType.STRING, enum: ["searchCatalog", "splitBudget", "recallMemory"] },
          args: { type: SchemaType.STRING, description: "JSON object of arguments" },
          why: { type: SchemaType.STRING },
        },
        required: ["tool", "args", "why"],
      },
    },
  },
  required: ["goal", "strategy", "toolCalls"],
};

/** Presenter: a short stylist's note for each final look. */
export const presenterSchema = {
  type: SchemaType.OBJECT,
  properties: {
    notes: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          lookIndex: { type: SchemaType.INTEGER },
          note: { type: SchemaType.STRING },
        },
        required: ["lookIndex", "note"],
      },
    },
  },
  required: ["notes"],
};

/**
 * ShopCurator (agents/shopCurator.js): the Shop products picked for this
 * shopper, each with a 1-10 score and a one-line reason.
 */
export const shopPicksSchema = {
  type: SchemaType.OBJECT,
  properties: {
    picks: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          id: { type: SchemaType.STRING },
          score: { type: SchemaType.INTEGER },
          reason: { type: SchemaType.STRING },
        },
        required: ["id", "score", "reason"],
      },
    },
    summary: { type: SchemaType.STRING },
  },
  required: ["picks", "summary"],
};

// ShopScout.QueryPlanner (agents/shopScout.js): Google Shopping searches
// that would suit this shopper, each with the reason a shopper would see.
export const shopQueriesSchema = {
  type: SchemaType.OBJECT,
  properties: {
    queries: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          query: { type: SchemaType.STRING },
          reason: { type: SchemaType.STRING },
        },
        required: ["query", "reason"],
      },
    },
  },
  required: ["queries"],
};
