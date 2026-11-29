/**
 * agents/memory.js
 *
 * Long-term memory for the agents, one Firestore document per user:
 *   users/{uid}/agentMemory/profile = {
 *     styleDna,        // last Style DNA, so StyleAnalyst refines instead of starting over
 *     ruleCounts,      // how often each critic rule fired across past runs
 *     lessons,         // short sentences derived from ruleCounts, fed to Planner + LookBuilder
 *     runs, updatedAt
 *   }
 *
 * Reads and writes never break a run: if Firestore is unavailable (or a
 * test passes a minimal fake), the run continues with empty memory.
 */
const LESSON_TEXT = {
  budget: "Past looks went over budget -- keep totals comfortably under it.",
  formality: "Past looks missed the requested formality -- match it closely.",
  weather: "Past looks didn't suit the weather -- check layers and fabrics.",
  avoid: "Past looks included things this person wants to avoid -- double-check the avoid list.",
  category: "Past looks were incomplete -- always a dress, or a top with a bottom.",
  styleFit: "Past looks drifted from this person's Style DNA -- stay close to it.",
  duplicate: "Past looks repeated each other -- make every look distinct.",
  unknownProduct: "Past looks used made-up product ids -- only use ids from the shortlist.",
  color: "Past looks had clashing colors -- keep palettes cohesive.",
  occasion: "Past looks didn't fit the occasion -- dress for it specifically.",
};

function memoryRef(firestore, uid) {
  return firestore.collection(`users/${uid}/agentMemory`).doc("profile");
}

export async function loadMemory(firestore, uid) {
  try {
    const snap = await memoryRef(firestore, uid).get();
    return snap.exists ? snap.data() : { runs: 0, ruleCounts: {}, lessons: [] };
  } catch {
    return { runs: 0, ruleCounts: {}, lessons: [], unavailable: true };
  }
}

/** Pure: fold this run's critic issues into the running counts + lessons. */
export function updateMemory(memory, { styleDna, rounds }) {
  const ruleCounts = { ...(memory.ruleCounts || {}) };
  rounds.forEach((round) =>
    (round.critique?.issues || []).forEach((issue) => {
      ruleCounts[issue.rule] = (ruleCounts[issue.rule] || 0) + 1;
    })
  );
  const lessons = Object.entries(ruleCounts)
    .filter(([rule, count]) => count >= 1 && LESSON_TEXT[rule])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([rule]) => LESSON_TEXT[rule]);
  return { styleDna, ruleCounts, lessons, runs: (memory.runs || 0) + 1, updatedAt: new Date().toISOString() };
}

export async function saveMemory(firestore, uid, memory) {
  try {
    await memoryRef(firestore, uid).set(memory);
    return true;
  } catch {
    return false;
  }
}
