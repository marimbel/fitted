/**
 * inspiration.js
 * Vanilla-JS click-through routing for the Inspiration (Look Book) page.
 *
 * Each Season card, Runway Edit, and Style tile is a link to
 * "inspiration.html?category=<slug>". Rather than building 15 separate
 * HTML pages for Project 1, a single query param decides which category
 * to show and this script swaps the homepage content (#mainContent) for
 * a shared detail-view template (#detailView), filling in that
 * category's title/description/photo from the categoryData object below.
 *
 * categoryData mirrors what would live in a real categories data file —
 * the same pattern frontend/src/data/products.js uses for the Fitting
 * Room — and the detail grid's repeated tiles are an explicit
 * placeholder (see the note rendered on the page itself), standing in
 * for a real catalog filter that would come later.
 */

const categoryData = {
  spring: {
    kind: "Season",
    title: "Spring",
    meta: "32 looks",
    desc: "Pastels, linen, and the year's first lightness.",
    img: "/images/inspiration/spring.jpg",
    alt: "Denim jacket, white top and jeans, boardwalk summer style",
  },
  summer: {
    kind: "Season",
    title: "Summer",
    meta: "28 looks",
    desc: "Effortless dressing, built for heat and light.",
    img: "/images/inspiration/summer.webp",
    alt: "Yellow linen shirt with denim shorts and loafers, classic-casual menswear",
  },
  fall: {
    kind: "Season",
    title: "Fall",
    meta: "41 looks",
    desc: "Texture, layering, and warmer neutrals.",
    img: "/images/inspiration/fall.jpg",
    alt: "Couple wrapped in blankets with a thermos in an autumn forest",
  },
  winter: {
    kind: "Season",
    title: "Winter",
    meta: "35 looks",
    desc: "Structured outerwear and rich tailoring.",
    img: "/images/inspiration/winter.jpg",
    alt: "Couple in dark tailored coats and snakeskin over-the-knee boots on a city street",
  },
  "quiet-luxury": {
    kind: "Style",
    title: "Quiet Luxury",
    meta: "Archetype",
    desc: "Minimal, classic looks and expensive-looking basics: clean lines, quiet colors and timeless pieces that don't chase a trend. Nothing here is shouting for attention, and that's the point.",
    img: "/images/inspiration/quiet-luxury.jpg",
    alt: "Tweed blazer, knit tie and tailored trousers, quiet luxury menswear styling",
  },
  coastal: {
    kind: "Style",
    title: "Coastal",
    meta: "Archetype",
    desc: "Linen, soft neutrals, and clothing that moves like it's already on vacation.",
    img: "/images/inspiration/coastal-minimalism.webp",
    alt: "White linen set on a beach at the shoreline",
  },
  tailored: {
    kind: "Style",
    title: "Tailored",
    meta: "Archetype",
    desc: "Sharp, structured pieces, from classic suiting to modern tailoring softened with unexpected fabrics.",
    img: "/images/inspiration/tailored.webp",
    alt: "Navy double-breasted blazer with tie, pocket square and watch",
  },
  romantic: {
    kind: "Style",
    title: "Romantic",
    meta: "Archetype",
    desc: "Soft fabrics, delicate detail, and a little drama.",
    img: "/images/inspiration/romantic.jpg",
    alt: "Embellished pale lavender tulle gown",
  },
  streetwear: {
    kind: "Style",
    title: "Streetwear",
    meta: "Archetype",
    desc: "Bold proportions, utility, and confidence.",
    img: "/images/inspiration/streetwear.jpg",
    alt: "Denim jacket and cargo pants, bold urban styling",
  },
  bohemian: {
    kind: "Style",
    title: "Bohemian",
    meta: "Archetype",
    desc: "Pattern, movement, and free-spirited layering.",
    img: "/images/inspiration/bohemian.jpg",
    alt: "Purple printed kaftan dress in a Moroccan courtyard",
  },
  "avant-garde": {
    kind: "Style",
    title: "Avant-Garde",
    meta: "Archetype",
    desc: "Sculptural shapes that challenge the everyday silhouette.",
    img: "/images/inspiration/avant-garde.webp",
    alt: "Oversized black tailored blazer, avant-garde runway styling",
  },
  edgy: {
    kind: "Style",
    title: "Edgy",
    meta: "Archetype",
    desc: "Hardware, leather, and a little attitude.",
    img: "/images/inspiration/edgy.jpg",
    alt: "Leather jacket with a plaid shirt tied at the waist, street style",
  },
};

document.addEventListener("DOMContentLoaded", renderFromUrl);

// Re-run whenever the user navigates with back/forward between
// "?category=..." states, since this is a client-side swap rather
// than a real page load for each category.
window.addEventListener("popstate", renderFromUrl);

/**
 * Reads ?category=<slug> from the URL and shows either the main
 * Inspiration page (#mainContent) or the shared detail template
 * (#detailView), filled in with that category's data.
 */
function renderFromUrl() {
  const params = new URLSearchParams(location.search);
  const slug = params.get("category");
  const mainContent = document.getElementById("mainContent");
  const detailView = document.getElementById("detailView");
  const data = slug && categoryData[slug];

  if (!mainContent || !detailView) return;

  if (!data) {
    mainContent.hidden = false;
    detailView.hidden = true;
    return;
  }

  mainContent.hidden = true;
  detailView.hidden = false;

  document.getElementById("detailKind").textContent = data.kind;
  document.getElementById("detailTitle").textContent = data.title;
  document.getElementById("detailMeta").textContent = data.meta;
  document.getElementById("detailDesc").textContent = data.desc;

  const hero = document.getElementById("detailHero");
  hero.innerHTML =
    '<img src="' + data.img + '" alt="' + data.alt + '" />' +
    '<span class="photo-tile-label">' + data.title + "</span>";

  // Pages with generated photos (window.INSPIRATION_PHOTOS, from
  // scripts/build_inspiration_photos.py -> js/inspirationPhotos.js) get
  // the real gallery: one section per item type plus a Women / Men /
  // Unisex choice. Anything else keeps the placeholder grid.
  const pagePhotos = (window.INSPIRATION_PHOTOS || {})[slug];
  const note = document.querySelector("#detailView .detail-note");
  removeGallery();
  if (pagePhotos) {
    document.getElementById("detailMeta").textContent = looksLabel(pagePhotos.photos.length);
    if (note) note.hidden = true;
    document.getElementById("detailGrid").hidden = true;
    renderGallery(data.title, pagePhotos);
  } else {
    if (note) note.hidden = false;
    document.getElementById("detailGrid").hidden = false;
    renderPlaceholderGrid(data);
  }

  window.scrollTo(0, 0);
}


/**
 * The six placeholder tiles reuse the same category photo as a stand-in
 * for a real filtered catalog grid -- see the italic note rendered
 * under the grid in inspiration.html for the honest explanation.
 */
function renderPlaceholderGrid(data) {
  const grid = document.getElementById("detailGrid");
  grid.innerHTML = "";
  for (let i = 1; i <= 6; i++) {
    const tile = document.createElement("div");
    tile.className = "img-zoom photo-tile detail-tile";
    tile.innerHTML =
      '<img src="' + data.img + '" alt="' + data.title + " look " + i + '" />' +
      '<span class="photo-tile-label">Look 0' + i + "</span>";
    grid.appendChild(tile);
  }
}

/* ------------------------------------------------------------------ */
/* Real-photo gallery                                                  */
/* ------------------------------------------------------------------ */

// What each "For" choice shows. Unisex = every piece, for anyone;
// photos filed in a Unisex_<item> folder appear under all three.
const GENDER_CHOICES = ["Unisex", "Women", "Men"];

function matchesGender(photo, choice) {
  return choice === "Unisex" || photo.gender === choice || photo.gender === "Unisex";
}

function looksLabel(count) {
  if (count === 0) return "Photos coming soon";
  return count + (count === 1 ? " look" : " looks");
}

/**
 * Builds the gallery for one page: a "For" pill row (Unisex / Women /
 * Men), a row of "Jump to" links, then one <section> per item type
 * (Tops, Sweaters, ...), in the order the generator script listed them.
 * The chosen gender lives in one plain variable; clicking a pill updates
 * it and redraws the sections -- the vanilla-JS version of React state.
 */
function renderGallery(pageTitle, page) {
  const hasGenders = page.photos.some((photo) => photo.gender !== "Unisex");
  let activeGender = "Unisex";

  const gallery = document.createElement("div");
  gallery.id = "inspGallery";
  gallery.className = "insp-gallery";

  const controls = document.createElement("div");
  controls.className = "insp-filters";
  if (hasGenders) {
    controls.appendChild(
      makePillRow("For", GENDER_CHOICES, (choice) => {
        activeGender = choice;
        drawSections();
      })
    );
  }
  const jumpRow = document.createElement("nav");
  jumpRow.className = "insp-filter-row insp-jump";
  jumpRow.setAttribute("aria-label", "Jump to an item type");
  controls.appendChild(jumpRow);
  gallery.appendChild(controls);

  const sections = document.createElement("div");
  gallery.appendChild(sections);

  const grid = document.getElementById("detailGrid");
  grid.parentNode.insertBefore(gallery, grid);
  drawSections();

  function drawSections() {
    sections.innerHTML = "";
    jumpRow.innerHTML = '<span class="insp-filter-label">Jump to</span>';
    jumpRow.hidden = page.categories.length < 2; // style pages have one section
    let total = 0;

    page.categories.forEach((category) => {
      const photos = page.photos.filter(
        (photo) => photo.category === category && matchesGender(photo, activeGender)
      );
      total += photos.length;
      const sectionId = "items-" + category.toLowerCase().replace(/[^a-z0-9]+/g, "-");

      // Jump link
      const link = document.createElement("a");
      link.className = "insp-jump-link";
      link.href = "#" + sectionId;
      link.textContent = category + (photos.length ? " (" + photos.length + ")" : "");
      // Scroll in place instead of following the #hash: changing the URL
      // fires "popstate", which would re-run renderFromUrl() and jump back
      // to the top of the page.
      link.addEventListener("click", (event) => {
        event.preventDefault();
        document.getElementById(sectionId).scrollIntoView({ behavior: "smooth", block: "start" });
      });
      jumpRow.appendChild(link);

      // Section: heading + grid of photos (or a "coming soon" line)
      const section = document.createElement("section");
      section.className = "insp-section";
      section.id = sectionId;
      const heading = document.createElement("div");
      heading.className = "insp-section-head";
      heading.innerHTML = "<h2></h2><span></span>";
      heading.querySelector("h2").textContent = category;
      heading.querySelector("span").textContent = looksLabel(photos.length);
      section.appendChild(heading);

      if (photos.length) {
        const sectionGrid = document.createElement("div");
        sectionGrid.className = "detail-grid insp-grid";
        section.appendChild(sectionGrid);
        // Long sections start as a preview (two rows on a laptop) with a
        // "Show all" button, so a page with 900 photos stays browsable.
        const preview = photos.slice(0, PREVIEW_COUNT);
        preview.forEach((photo) => sectionGrid.appendChild(makeTile(pageTitle, photo)));
        if (photos.length > PREVIEW_COUNT) {
          const more = document.createElement("button");
          more.type = "button";
          more.className = "insp-show-more";
          more.textContent = "Show all " + photos.length + " " + category.toLowerCase();
          more.addEventListener("click", () => {
            photos.slice(PREVIEW_COUNT).forEach((photo) => sectionGrid.appendChild(makeTile(pageTitle, photo)));
            more.remove();
          });
          section.appendChild(more);
        }
      } else {
        const empty = document.createElement("p");
        empty.className = "insp-empty";
        const allPhotosHere = page.photos.some((photo) => photo.category === category);
        empty.textContent = allPhotosHere
          ? "No " + activeGender.toLowerCase() + "'s " + category.toLowerCase() + " in this edit yet."
          : "Photos coming soon.";
        section.appendChild(empty);
      }
      sections.appendChild(section);
    });

    document.getElementById("detailMeta").textContent = looksLabel(total);
  }
}

const PREVIEW_COUNT = 14; // photos shown per section before "Show all"

/**
 * One small item tile: the photo (a <button> that opens the pop-up) plus
 * a heart <button> in its corner that adds/removes the item from My
 * Closet directly. They're siblings inside a wrapper because a button
 * can't contain another button.
 */
function makeTile(pageTitle, photo) {
  const wrap = document.createElement("div");
  wrap.className = "insp-tile-wrap";
  wrap.dataset.itemId = photo.id;

  const tile = document.createElement("button");
  tile.type = "button";
  tile.className = "insp-tile img-zoom";
  tile.setAttribute("aria-label", photo.name + " -- open details");
  const img = document.createElement("img");
  img.src = photo.src;
  img.alt = "";
  img.loading = "lazy"; // only download what scrolls into view
  tile.appendChild(img);
  tile.addEventListener("click", () => openItemModal(pageTitle, photo));

  const heart = document.createElement("button");
  heart.type = "button";
  heart.className = "insp-heart";
  heart.addEventListener("click", () => {
    const saved = toggleCloset(photo, pageTitle);
    syncSavedState(photo.id, saved);
  });

  wrap.appendChild(tile);
  wrap.appendChild(heart);
  renderHeart(heart, isInCloset(photo.id));
  return wrap;
}

function renderHeart(heart, saved) {
  heart.classList.toggle("is-active", saved);
  heart.innerHTML = saved ? "&#9829;" : "&#9825;"; // filled vs outline
  heart.setAttribute("aria-pressed", saved ? "true" : "false");
  heart.setAttribute("aria-label", saved ? "Remove from My Closet" : "Add to My Closet");
}

/** Update every heart for this item (tile + pop-up) after a change. */
function syncSavedState(itemId, saved) {
  document
    .querySelectorAll('.insp-tile-wrap[data-item-id="' + itemId + '"] .insp-heart')
    .forEach((heart) => renderHeart(heart, saved));
  if (modalItem && modalItem.photo.id === itemId) renderModalSavedState(saved);
}

/* ------------------------------------------------------------------ */
/* My Closet (shared with the React app through localStorage)          */
/* ------------------------------------------------------------------ */
// Same two keys as src/services/closetStorage.js in the React app:
//   fitted.closet.ids   -> ["p03", "insp-fall-3f9a1c2b4d", ...]
//   fitted.closet.items -> { "insp-fall-...": {id, name, category, price, image} }
// so anything saved here shows up on the app's My Looks page.
const CLOSET_IDS_KEY = "fitted.closet.ids";
const CLOSET_ITEMS_KEY = "fitted.closet.items";
const CLOSET_REMOVED_KEY = "fitted.closet.removed";

function readStorage(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value == null ? fallback : value;
  } catch (err) {
    return fallback; // storage blocked (e.g. private mode) -- just don't remember
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    // storage full or blocked
  }
}

function isInCloset(itemId) {
  return readStorage(CLOSET_IDS_KEY, []).includes(itemId);
}

/** Adds the item if it isn't saved yet, removes it if it is. Returns the new state. */
function toggleCloset(photo, pageTitle) {
  const ids = readStorage(CLOSET_IDS_KEY, []);
  const items = readStorage(CLOSET_ITEMS_KEY, {});
  const saved = ids.includes(photo.id);
  // Removals are remembered (fitted.closet.removed) so that, for a
  // signed-in user, the app's sync with the server copy doesn't bring an
  // un-hearted item back (see src/services/closetSync.js).
  const removed = readStorage(CLOSET_REMOVED_KEY, []);
  if (saved) {
    writeStorage(CLOSET_IDS_KEY, ids.filter((id) => id !== photo.id));
    writeStorage(CLOSET_REMOVED_KEY, removed.concat(photo.id));
    delete items[photo.id];
  } else {
    writeStorage(CLOSET_IDS_KEY, ids.concat(photo.id));
    writeStorage(CLOSET_REMOVED_KEY, removed.filter((id) => id !== photo.id));
    items[photo.id] = closetItemFor(photo, pageTitle);
  }
  writeStorage(CLOSET_ITEMS_KEY, items);
  // GA4 event for this static page (gtag comes from the snippet in
  // inspiration.html's <head>; skipped if GA4 isn't loaded).
  if (typeof window.gtag === "function") {
    window.gtag("event", saved ? "remove_from_closet" : "save_to_closet", {
      item_category: photo.category,
      page_title: pageTitle,
    });
  }
  return !saved;
}

/**
 * The item as the React app stores it: product-shaped, so My Looks and
 * the Fitting Room can show it like any other piece. Absolute image URL
 * so it also works from app.html (and for the Virtual Try-On call).
 */
function closetItemFor(photo, pageTitle) {
  return {
    id: photo.id,
    name: photo.name,
    category: photo.category,
    price: photo.price,
    image: new URL(photo.src, location.origin).href,
    source: "Inspiration: " + pageTitle,
  };
}

/** Save the item to My Closet if it isn't there yet (never removes it). */
function ensureInCloset(photo, pageTitle) {
  if (!isInCloset(photo.id)) toggleCloset(photo, pageTitle);
  syncSavedState(photo.id, true);
}

/* ------------------------------------------------------------------ */
/* Try it on + boards (shared with the React app through localStorage) */
/* ------------------------------------------------------------------ */
// fitted.tryon.queue  -> items the Fitting Room should put in its try-on
//                        queue on its next load (closetStorage.takePendingTryOn)
// fitted.closet.boards -> [{ id, name, itemIds, lookIds }], the same
//                        boards as My Looks and the Fitting Room
const TRYON_QUEUE_KEY = "fitted.tryon.queue";
const BOARDS_KEY = "fitted.closet.boards";

/** Save the item, hand it to the Fitting Room, and open the Fitting Room. */
function tryOnInFittingRoom(photo, pageTitle) {
  ensureInCloset(photo, pageTitle);
  const queue = readStorage(TRYON_QUEUE_KEY, []).filter((item) => item.id !== photo.id);
  writeStorage(TRYON_QUEUE_KEY, queue.concat(closetItemFor(photo, pageTitle)));
  if (typeof window.gtag === "function") {
    window.gtag("event", "inspiration_try_on", { item_category: photo.category, page_title: pageTitle });
  }
  window.location.href = "/app.html#/";
}

function readBoards() {
  const boards = readStorage(BOARDS_KEY, []);
  return Array.isArray(boards) ? boards : [];
}

/** Same id format as makeBoard() in src/components/ClosetBoards.jsx. */
function newBoardId() {
  return "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/** Put the item on the board, or take it off. Adding also saves it to My Closet. */
function toggleOnBoard(boardId, photo, pageTitle) {
  const boards = readBoards().map((board) => {
    if (board.id !== boardId) return board;
    const itemIds = board.itemIds || [];
    const onBoard = itemIds.includes(photo.id);
    return Object.assign({}, board, {
      itemIds: onBoard ? itemIds.filter((id) => id !== photo.id) : itemIds.concat(photo.id),
    });
  });
  writeStorage(BOARDS_KEY, boards);
  const board = boards.find((b) => b.id === boardId);
  if (board && board.itemIds.includes(photo.id)) ensureInCloset(photo, pageTitle);
}

function createBoardWith(name, photo, pageTitle) {
  const clean = name.trim().slice(0, 40);
  if (!clean) return;
  writeStorage(BOARDS_KEY, readBoards().concat({ id: newBoardId(), name: clean, itemIds: [photo.id], lookIds: [] }));
  ensureInCloset(photo, pageTitle);
}

/** Draw one checkbox per board, ticked when this item is on it. */
function renderModalBoards() {
  const list = document.getElementById("itemModalBoardList");
  if (!list || !modalItem) return;
  const boards = readBoards();
  list.innerHTML = "";
  if (boards.length === 0) {
    const none = document.createElement("p");
    none.className = "item-modal-boards-empty";
    none.textContent = "No boards yet. Name one below.";
    list.appendChild(none);
    return;
  }
  boards.forEach((board) => {
    const label = document.createElement("label");
    label.className = "item-modal-board-option";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = (board.itemIds || []).includes(modalItem.photo.id);
    box.addEventListener("change", () => {
      toggleOnBoard(board.id, modalItem.photo, modalItem.pageTitle);
      renderModalBoards();
    });
    label.appendChild(box);
    label.appendChild(document.createTextNode(" " + board.name));
    list.appendChild(label);
  });
}

/* ------------------------------------------------------------------ */
/* Item pop-up                                                         */
/* ------------------------------------------------------------------ */
let itemModal = null; // the Bootstrap Modal instance, created on first use
let modalItem = null; // { photo, pageTitle } currently shown

function openItemModal(pageTitle, photo) {
  modalItem = { photo: photo, pageTitle: pageTitle };
  const image = document.getElementById("itemModalImage");
  image.src = photo.src;
  image.alt = photo.name;
  document.getElementById("itemModalGroup").textContent = pageTitle;
  document.getElementById("itemModalTitle").textContent = photo.category;
  document.getElementById("itemModalMeta").textContent =
    (photo.gender === "Unisex" ? "Unisex" : photo.gender + "'s") + " \u00b7 " + photo.category;
  document.getElementById("itemModalPrice").textContent = photo.price ? "$" + photo.price : "\u2014";
  const source = document.getElementById("itemModalSource");
  source.hidden = !photo.source;
  if (photo.source) source.href = photo.source;
  renderModalSavedState(isInCloset(photo.id));
  renderModalBoards();

  if (!itemModal) itemModal = new bootstrap.Modal(document.getElementById("itemModal"));
  itemModal.show();
}

function renderModalSavedState(saved) {
  const addButton = document.getElementById("itemModalAdd");
  const heart = document.getElementById("itemModalHeart");
  addButton.textContent = saved ? "\u2713 In My Closet" : "Add to My Closet";
  addButton.classList.toggle("btn-dark", !saved);
  addButton.classList.toggle("btn-outline", saved);
  heart.classList.toggle("is-active", saved);
  heart.innerHTML = saved ? "&#9829;" : "&#9825;"; // filled vs outline heart
  heart.setAttribute("aria-pressed", saved ? "true" : "false");
  heart.setAttribute("aria-label", saved ? "Remove from My Closet" : "Save to My Closet");
}

// Both buttons do the same thing -- like the heart and "Add to Closet"
// button on the app's ProductCard, they show and toggle ONE saved state.
function handleModalToggle() {
  if (!modalItem) return;
  const saved = toggleCloset(modalItem.photo, modalItem.pageTitle);
  syncSavedState(modalItem.photo.id, saved);
}

document.addEventListener("DOMContentLoaded", () => {
  const addButton = document.getElementById("itemModalAdd");
  const heart = document.getElementById("itemModalHeart");
  if (addButton) addButton.addEventListener("click", handleModalToggle);
  if (heart) heart.addEventListener("click", handleModalToggle);

  const tryOnButton = document.getElementById("itemModalTryOn");
  if (tryOnButton) {
    tryOnButton.addEventListener("click", () => {
      if (modalItem) tryOnInFittingRoom(modalItem.photo, modalItem.pageTitle);
    });
  }
  const boardForm = document.getElementById("itemModalBoardForm");
  if (boardForm) {
    boardForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const input = document.getElementById("itemModalBoardName");
      if (!modalItem || !input.value.trim()) return;
      createBoardWith(input.value, modalItem.photo, modalItem.pageTitle);
      input.value = "";
      renderModalBoards();
    });
  }
});

/** One labelled row of pill buttons; only one pill is active at a time. */
function makePillRow(label, values, onPick) {
  const row = document.createElement("div");
  row.className = "insp-filter-row";
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", label);
  const heading = document.createElement("span");
  heading.className = "insp-filter-label";
  heading.textContent = label;
  row.appendChild(heading);
  values.forEach((value, index) => {
    const pill = document.createElement("button");
    pill.type = "button";
    pill.className = "insp-pill" + (index === 0 ? " is-active" : "");
    pill.textContent = value;
    pill.setAttribute("aria-pressed", index === 0 ? "true" : "false");
    pill.addEventListener("click", () => {
      row.querySelectorAll(".insp-pill").forEach((other) => {
        other.classList.remove("is-active");
        other.setAttribute("aria-pressed", "false");
      });
      pill.classList.add("is-active");
      pill.setAttribute("aria-pressed", "true");
      onPick(value);
    });
    row.appendChild(pill);
  });
  return row;
}

function removeGallery() {
  const existing = document.getElementById("inspGallery");
  if (existing) existing.remove();
}

/**
 * Keep each card's "N looks" on the main page in step with the real
 * photo count, for pages that have generated photos.
 */
document.addEventListener("DOMContentLoaded", () => {
  const allPages = window.INSPIRATION_PHOTOS || {};
  Object.keys(allPages).forEach((pageSlug) => {
    const card = document.querySelector('.season-card[href="inspiration.html?category=' + pageSlug + '"]');
    const meta = card && card.querySelector(".season-meta span");
    if (meta) meta.textContent = looksLabel(allPages[pageSlug].photos.length);
  });
});
