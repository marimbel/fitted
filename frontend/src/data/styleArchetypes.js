/**
 * data/styleArchetypes.js
 *
 * The "Explore by Style" half of the Fitting Room's Explore Your Style
 * flow (ExploreStyleModal.jsx) -- a trimmed copy of the Runway Edit and
 * Style entries from the Inspiration page's own categoryData
 * (public/js/inspiration.js), kept in sync the same deliberate way
 * src/data/products.js and backend/data/products.js are: Inspiration is
 * a vanilla-JS static page (Project 1's part of the spec) and this is
 * React source, so the two can't literally share one file, but the
 * slugs/images/titles here must match inspiration.js's so "View in
 * Inspiration" links actually land on the right look.
 *
 * Picking one of these sends its `img` to the real StyleScout agent
 * (POST /api/style-search) as the reference photo -- "find me more
 * things that look like this" -- so exploring by style is genuinely
 * backed by the same visual-similarity search the rest of the app
 * uses, not a hardcoded style-to-product mapping.
 */
export const STYLE_ARCHETYPES = [
  {
    slug: "quiet-luxury",
    title: "Quiet Luxury",
    desc: "Minimal, classic looks and expensive-looking basics: clean lines, quiet colors, timeless pieces.",
    img: "/images/inspiration/quiet-luxury.jpg",
  },
  {
    slug: "coastal-minimalism",
    title: "Coastal Minimalism",
    desc: "Linen, soft neutrals, and clothing that moves like it's already on vacation.",
    img: "/images/inspiration/coastal-minimalism.webp",
  },
  {
    slug: "tailored",
    title: "Tailored",
    desc: "Sharp, structured pieces, from classic suiting to modern tailoring softened with unexpected fabrics.",
    img: "/images/inspiration/tailored.webp",
  },
  {
    slug: "romantic",
    title: "Romantic",
    desc: "Soft fabrics, delicate detail, and a little drama.",
    img: "/images/inspiration/romantic.jpg",
  },
  {
    slug: "streetwear",
    title: "Streetwear",
    desc: "Bold proportions, utility, and confidence.",
    img: "/images/inspiration/streetwear.jpg",
  },
  {
    slug: "bohemian",
    title: "Bohemian",
    desc: "Pattern, movement, and free-spirited layering.",
    img: "/images/inspiration/bohemian.jpg",
  },
  {
    slug: "avant-garde",
    title: "Avant-Garde",
    desc: "Sculptural shapes that challenge the everyday silhouette.",
    img: "/images/inspiration/avant-garde.webp",
  },
  {
    slug: "edgy",
    title: "Edgy",
    desc: "Hardware, leather, and a little attitude.",
    img: "/images/inspiration/edgy.jpg",
  },
];
