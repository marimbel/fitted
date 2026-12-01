/**
 * utils/styleSearch.js
 *
 * Turns a typed or spoken style request ("I am looking for fall clothes,
 * warm, maybe a poncho.") into a search over the Fitting Room's rack.
 *
 * Matching the whole sentence against product names finds nothing, so:
 *   1. split it into keywords, dropping filler words ("I", "looking", "maybe");
 *   2. a product matches if ANY keyword is in its name or category, or the
 *      keyword hints at its category ("warm", "poncho", "fall" -> Outerwear);
 *   3. if nothing matches, the caller shows everything with a note instead
 *      of an empty grid.
 */

const STOP_WORDS = new Set(
  "i im i'm am a an the and or but for to of in on at with my me some something maybe looking look want need wear wearing find show get like would could please really just clothes clothing outfit outfits piece pieces item items style styles under over around about dollars dollar usd that this it is are be no not without nothing too very".split(" ")
);

// Words that point at a catalog category even when no product name contains them.
const CATEGORY_HINTS = {
  warm: ["Outerwear"],
  cozy: ["Outerwear"],
  fall: ["Outerwear"],
  autumn: ["Outerwear"],
  winter: ["Outerwear"],
  cold: ["Outerwear"],
  poncho: ["Outerwear"],
  cape: ["Outerwear"],
  coat: ["Outerwear"],
  jacket: ["Outerwear"],
  layer: ["Outerwear"],
  sweater: ["Tops"],
  knit: ["Tops"],
  shirt: ["Tops"],
  top: ["Tops"],
  blouse: ["Tops"],
  dress: ["Dresses"],
  gown: ["Dresses"],
  pants: ["Bottoms"],
  trousers: ["Bottoms"],
  jeans: ["Bottoms"],
  skirt: ["Bottoms"],
  shorts: ["Bottoms"],
  shoes: ["Shoes"],
  sneakers: ["Shoes"],
  boots: ["Shoes"],
  heels: ["Shoes"],
};

// Season/temperature words that also match warm pieces by name
// (a turtleneck is a Top, but it's still what "warm" means).
const WARM_WORDS = new Set(["warm", "cozy", "fall", "autumn", "winter", "cold"]);
const WARM_NAMES = ["turtleneck", "knit", "wool", "shearling", "quilted", "sweater", "cardigan", "fleece"];

/** "I am looking for fall clothes, warm, maybe a poncho." -> ["fall", "warm", "poncho"] */
export function searchKeywords(text) {
  return [
    ...new Set(
      String(text || "")
        .toLowerCase()
        .replace(/[^a-z0-9'\s-]/g, " ")
        .split(/\s+/)
        .map((word) => word.replace(/'s$/, ""))
        .filter((word) => word.length > 1 && !STOP_WORDS.has(word) && !/^\d+$/.test(word))
    ),
  ];
}

function singular(word) {
  return word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : word;
}

/** Does this product match any of the keywords? */
export function productMatches(product, keywords) {
  const haystack = `${product.name} ${product.category}`.toLowerCase();
  return keywords.some((word) => {
    const base = singular(word);
    if (haystack.includes(word) || haystack.includes(base)) return true;
    if (WARM_WORDS.has(word) && WARM_NAMES.some((name) => haystack.includes(name))) return true;
    const hinted = CATEGORY_HINTS[word] || CATEGORY_HINTS[base];
    return Boolean(hinted && hinted.includes(product.category));
  });
}
