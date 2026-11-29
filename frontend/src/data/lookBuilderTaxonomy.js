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
