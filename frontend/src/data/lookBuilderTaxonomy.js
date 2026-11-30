/**
 * lookBuilderTaxonomy.js
 *
 * The choices the LookBuilder popup (components/LookBuilderModal.jsx)
 * walks through AFTER its photo comparisons: who the look is for, then
 * the season, then the kind of piece for that season.
 *
 * Winter, Summer and Spring's "Jackets" come straight from the project
 * brief; the rest of Spring and all of Fall were left as "finish the
 * rest with assumption", so those are sensible fill-ins -- edit this
 * file to change them, nothing else needs to know.
 *
 * `catalogCategory` maps a quiz answer onto one of the catalog's own
 * filter categories (CATEGORIES in products.js) so the product grid
 * can be pointed at something relevant when the quiz ends. It's null
 * where today's small mock catalog has nothing to show for that answer
 * (hats, scarves, swimwear) -- the answer still reaches the agent
 * pipeline as a "must have", it just doesn't filter the grid.
 */
export const GENDERS = ["Men", "Women", "Unisex"];

export const SEASONS = ["Winter", "Spring", "Summer", "Fall"];

export const SEASON_CATEGORIES = {
  Winter: [
    { label: "Outerwear", catalogCategory: "Outerwear" },
    { label: "Sweaters", catalogCategory: "Tops" },
    { label: "Boots", catalogCategory: "Shoes" },
    { label: "Hats", catalogCategory: null },
    { label: "Scarves", catalogCategory: null },
  ],
  Spring: [
    { label: "Jackets", catalogCategory: "Outerwear" },
    { label: "Light Sweaters", catalogCategory: "Tops" },
    { label: "Shirts", catalogCategory: "Tops" },
    { label: "Trousers", catalogCategory: "Bottoms" },
    { label: "Sneakers", catalogCategory: "Shoes" },
  ],
  Summer: [
    { label: "Swimwear", catalogCategory: null },
    { label: "Shorts", catalogCategory: "Bottoms" },
    { label: "Tank Tops", catalogCategory: "Tops" },
    { label: "Shirts", catalogCategory: "Tops" },
    { label: "Shoes", catalogCategory: "Shoes" },
  ],
  Fall: [
    { label: "Jackets", catalogCategory: "Outerwear" },
    { label: "Sweaters", catalogCategory: "Tops" },
    { label: "Jeans", catalogCategory: "Bottoms" },
    { label: "Boots", catalogCategory: "Shoes" },
    { label: "Scarves", catalogCategory: null },
  ],
};

// How dressed-up each photo style reads, on the same 1 (very casual)
// to 5 (very formal) scale the backend's styleRequestSchema uses.
// Styles not listed here fall back to a neutral 3.
export const STYLE_FORMALITY = {
  "Business Casual": 4,
  Casual: 2,
  Streetwear: 2,
  Luxury: 4,
  Tailored: 4,
  Bohemian: 2,
  Coastal: 2,
  Edgy: 2,
  Summer: 2,
  Swimwear: 1,
};

// ---------------------------------------------------------------------
// LookBuilder's questions (components/LookBuilderModal.jsx). Each list is
// what the user taps through; edit here to change the choices.
// ---------------------------------------------------------------------

// Question 1. `formality` uses the same 1 (very casual) to 5 (very
// formal) scale as the backend's styleRequestSchema.
export const OCCASIONS = [
  { label: "Business Casual", formality: 4 },
  { label: "Office / Work", formality: 4 },
  { label: "Job Interview", formality: 5 },
  { label: "Date Night", formality: 3 },
  { label: "Wedding Guest", formality: 5 },
  { label: "Party / Night Out", formality: 3 },
  { label: "Brunch", formality: 2 },
  { label: "Vacation", formality: 2 },
  { label: "Beach Day", formality: 1 },
  { label: "Workout Clothes", formality: 1 },
  { label: "Lounge / At Home", formality: 1 },
  { label: "Concert / Festival", formality: 2 },
  { label: "Graduation", formality: 4 },
  { label: "Holiday Event", formality: 4 },
  { label: "Fun / Everyday", formality: 2 },
  { label: "Just Looking", formality: 3 },
];

// `budget` is the most to spend on the whole look (0 = no limit), the
// same "0 means not mentioned" convention the schema uses.
export const BUDGETS = [
  { label: "Under $50", budget: 50 },
  { label: "$50–$100", budget: 100 },
  { label: "$100–$200", budget: 200 },
  { label: "$200–$400", budget: 400 },
  { label: "$400+", budget: 800 },
  { label: "No limit", budget: 0 },
];

export const COLORS = ["Neutrals", "Black", "White", "Earth tones", "Pastels", "Brights", "Navy", "Red", "Pink", "Green", "Blue", "Jewel tones"];

export const FABRICS = ["Cotton", "Linen", "Denim", "Silk / Satin", "Wool / Cashmere", "Leather", "Knit", "Performance / Athletic", "Sustainable"];

export const FITS = ["Relaxed", "Tailored", "Oversized", "Fitted", "Flowy", "Cropped"];

export const LOOKBUILDER_SEASONS = ["Spring", "Summer", "Fall", "Winter", "Any season"];

export const AVOIDS = ["Bright colors", "Bold prints", "Short hemlines", "Heels", "Tight fits", "Leather", "Logos", "Wool"];

// The last question: which kind of piece, mapped onto the catalog's own
// filter categories (CATEGORIES in products.js) where there is one.
export const PIECES = [
  { label: "A full outfit", catalogCategory: null },
  { label: "Dresses", catalogCategory: "Dresses" },
  { label: "Tops", catalogCategory: "Tops" },
  { label: "Bottoms", catalogCategory: "Bottoms" },
  { label: "Outerwear", catalogCategory: "Outerwear" },
  { label: "Shoes", catalogCategory: "Shoes" },
];
