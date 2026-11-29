#!/usr/bin/env python3
"""
build_inspiration_photos.py

Turns the raw photos in inspiration/ (hand-picked, or downloaded by
scripts/fetch_inspiration_images.py) into what the Inspiration (Look
Book) page's detail views load:

  1. web-sized JPEGs in frontend/public/images/inspiration/<page>/, and
  2. frontend/public/js/inspirationPhotos.js, which defines
       window.INSPIRATION_PHOTOS = {
         "quiet-luxury": {
           title: "Quiet Luxury",
           categories: ["Knitwear", "Coats", ...],     // section order
           photos: [ {id, src, category, gender, name, price, source?}, ... ]
         },
         ...
       }
     for public/js/inspiration.js to read.

Which pages exist and how each one is split into item types comes from
scripts/inspiration_groups.json (shared with the fetch tool). Folder
layout, per group:

    inspiration/<Group>/<Item type>/Feminine_<x>/photo   -> Women
    inspiration/<Group>/<Item type>/Masculine_<x>/photo  -> Men
    inspiration/<Group>/<Item type>/Unisex_<x>/photo     -> Unisex
    inspiration/<Group>/<Item type>/photo                -> Unisex

Every item type in the config gets a section on its page, even before it
has photos (the page then says "coming soon"). An item-type folder that
isn't in the config still shows up, after the configured ones.

Prices are ESTIMATES (the photos aren't real products): a range per item
type from the config, scaled per group, picked deterministically from the
photo's content so the same photo always shows the same price.

Re-runs are quick: photos already resized (and unchanged) are skipped.
Re-run after adding photos, from the repo root:

    python3 scripts/build_inspiration_photos.py

Requires Pillow (pip install Pillow).
"""
import hashlib
import json
import os

from PIL import Image, ImageOps

CONFIG_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "inspiration_groups.json")
SEASON_SOURCE = "inspiration"
OUTPUT_DIR = "frontend/public/images/inspiration"
MANIFEST_PATH = "frontend/public/js/inspirationPhotos.js"
MAX_SIZE = (600, 800)
CUTOUT_DIR = "inspiration_cutouts"  # filled by scripts/remove_backgrounds.py
# Optional: serve the photos from Cloud Storage instead of the app's own
# server (see scripts/upload_images_to_gcs.sh). When set, e.g.
#   INSPIRATION_IMAGE_BASE=https://storage.googleapis.com/fitted-images/inspiration
# the manifest points every photo there.
IMAGE_BASE = os.environ.get("INSPIRATION_IMAGE_BASE", "").rstrip("/") or "/images/inspiration"

# Whole-outfit photos from the LookBuilder examples, added to these pages
# as an extra "Outfits" section.
OUTFIT_PAGES = {
    "tailored": ("Tailored", ["LookAgentBuilder/business_casual"]),  # business casual lives on Tailored
    "streetwear": ("Streetwear", ["LookAgentBuilder/streetwear"]),
}
OUTFIT_CATEGORY = "Outfits"


def slug(text):
    return "-".join("".join(ch if ch.isalnum() else " " for ch in text.lower()).split())


def clean(name):
    return " ".join(name.split())


def gender_from(names):
    """Find a gender word in a list of folder names (closest first)."""
    for name in names:
        word = "".join(ch for ch in name.lower() if ch.isalpha())
        if word.startswith(("feminine", "women", "womens")) or word.endswith(("feminine", "women")):
            return "Women"
        if word.startswith(("masculine", "mens")) or word.endswith(("masculine", "men")) or word == "men":
            return "Men"
        if "unisex" in word:
            return "Unisex"
    return "Unisex"


def estimate_price(config, group_title, category, digest):
    ranges = config.get("price_ranges", {})
    name = category.lower()
    low, high = next((ranges[k] for k in ranges if not k.startswith("_") and k in name), (40, 150))
    multiplier = config.get("price_multipliers", {}).get(group_title, 1.0)
    position = int(digest[:8], 16) / 0xFFFFFFFF  # 0..1, stable for this photo
    price = (low + (high - low) * position) * multiplier
    return int(round(price / 5.0) * 5) or 5


class Publisher:
    def __init__(self, config):
        self.config = config
        self.pages = {}
        self.written = set()

    def page(self, page_slug, title):
        return self.pages.setdefault(
            page_slug, {"title": title, "categories": [], "photos": [], "hashes": set()}
        )

    def add_category(self, page_slug, title, category):
        page = self.page(page_slug, title)
        if category not in page["categories"]:
            page["categories"].append(category)

    def add(self, page_slug, title, path, category, gender, source=None):
        page = self.page(page_slug, title)
        self.add_category(page_slug, title, category)
        with open(path, "rb") as f:
            digest = hashlib.md5(f.read()).hexdigest()
        if digest in page["hashes"]:
            return
        page["hashes"].add(digest)

        base = slug(os.path.splitext(os.path.basename(path))[0])[:40]
        file_name = f"{slug(category)}-{gender.lower()}-{base}.jpg"
        out_dir = os.path.join(OUTPUT_DIR, page_slug)
        os.makedirs(out_dir, exist_ok=True)
        out_path = os.path.join(out_dir, file_name)
        if out_path in self.written:
            file_name = f"{slug(category)}-{gender.lower()}-{base}-{digest[:6]}.jpg"
            out_path = os.path.join(out_dir, file_name)

        # A background-removed version from scripts/remove_backgrounds.py
        # (person/product on cream) replaces the original when it exists.
        cutout = os.path.join(CUTOUT_DIR, digest + ".jpg")
        image_source = cutout if os.path.exists(cutout) else path

        # Already resized on an earlier run and the source hasn't changed
        # since? Skip the slow decode/resize -- re-runs only do new photos.
        up_to_date = os.path.exists(out_path) and os.path.getmtime(out_path) >= os.path.getmtime(image_source)
        if not up_to_date:
            try:
                image = Image.open(image_source)
                image.load()
            except Exception:
                return
            image = ImageOps.exif_transpose(image).convert("RGB")
            image.thumbnail(MAX_SIZE)
            image.save(out_path, "JPEG", quality=80, optimize=True)
        self.written.add(out_path)

        photo = {
            "id": f"insp-{page_slug}-{digest[:10]}",  # stable id for My Closet
            "src": f"{IMAGE_BASE}/{page_slug}/{file_name}",
            "category": category,
            "gender": gender,
            "name": f"{title} {category}",
            "price": estimate_price(self.config, title, category, digest),
        }
        if source and source.get("page_url"):
            photo["source"] = source["page_url"]
        # Sort key only (not written out): hand-picked photos first, then
        # web photos in the search engine's relevance order.
        photo["_rank"] = source["rank"] if source and "rank" in source else -1
        page["photos"].append(photo)


def walk_files(top):
    for root, dirs, files in os.walk(top):
        dirs[:] = sorted(d for d in dirs if not d.startswith(("_", ".")))
        sources = {}
        if "_sources.json" in files:
            with open(os.path.join(root, "_sources.json")) as f:
                sources = {entry.get("file"): dict(entry, rank=i) for i, entry in enumerate(json.load(f))}
        for name in sorted(files):
            if not name.startswith((".", "_")):
                yield root, os.path.join(root, name), sources.get(name)


def find_dir(parent, wanted):
    if not os.path.isdir(parent):
        return None
    for name in os.listdir(parent):
        if clean(name).lower() == clean(wanted).lower() and os.path.isdir(os.path.join(parent, name)):
            return os.path.join(parent, name)
    return None


def collect_group(pub, group):
    title = group["title"]
    page_slug = slug(title)
    for category in group["categories"]:
        pub.add_category(page_slug, title, category)  # section even while empty
    group_dir = find_dir(SEASON_SOURCE, group["folder"])
    if not group_dir:
        return
    for category_name in sorted(os.listdir(group_dir)):
        category_dir = os.path.join(group_dir, category_name)
        if not os.path.isdir(category_dir) or category_name.startswith((".", "_")):
            continue
        category = clean(category_name)
        # Match the config's spelling/case for the section name.
        category = next((c for c in group["categories"] if c.lower() == category.lower()), category)
        pub.add_category(page_slug, title, category)
        for root, path, source in walk_files(category_dir):
            below = os.path.relpath(root, category_dir).split(os.sep)
            below = [] if below == ["."] else below
            pub.add(page_slug, title, path, category, gender_from(list(reversed(below))), source)


def collect_outfits(pub):
    for page_slug, (title, folders) in OUTFIT_PAGES.items():
        for folder in folders:
            for root, path, _source in walk_files(folder):
                pub.add(page_slug, title, path, OUTFIT_CATEGORY, gender_from([os.path.basename(root)]))


def remove_stale(pub):
    not_removed = []
    for entry in os.listdir(OUTPUT_DIR):
        page_dir = os.path.join(OUTPUT_DIR, entry)
        if not os.path.isdir(page_dir):
            continue
        for name in os.listdir(page_dir):
            path = os.path.join(page_dir, name)
            if path not in pub.written and not name.startswith("."):
                try:
                    os.remove(path)
                except OSError:
                    not_removed.append(path)
    return not_removed


def order_photos(page):
    """Section by section (in the config's order): hand-picked photos first,
    then by search relevance, alternating Women / Men / Unisex so a
    section's first row shows a mix rather than one gender."""
    ordered = []
    for category in page["categories"]:
        by_gender = {}
        for photo in sorted((p for p in page["photos"] if p["category"] == category),
                            key=lambda p: (p["_rank"], p["src"])):
            by_gender.setdefault(photo["gender"], []).append(photo)
        queues = [by_gender[g] for g in ("Women", "Men", "Unisex") if g in by_gender]
        while any(queues):
            for queue in queues:
                if queue:
                    ordered.append(queue.pop(0))
    return [{k: v for k, v in p.items() if not k.startswith("_")} for p in ordered]


def write_manifest(pub):
    lines = [
        "/**",
        " * inspirationPhotos.js",
        " *",
        " * GENERATED by scripts/build_inspiration_photos.py -- re-run that",
        " * script instead of editing this file by hand. One entry per",
        " * Inspiration detail page: its item-type sections in display order,",
        " * and its photos with an id (for My Closet), item type, gender, name",
        " * and ESTIMATED price. inspiration.js reads window.INSPIRATION_PHOTOS.",
        " */",
        "window.INSPIRATION_PHOTOS = {",
    ]
    for page_slug in sorted(pub.pages):
        page = pub.pages[page_slug]
        photos = order_photos(page)
        lines.append(f"  {json.dumps(page_slug)}: {{")
        lines.append(f"    title: {json.dumps(page['title'])},")
        lines.append(f"    categories: {json.dumps(page['categories'])},")
        lines.append("    photos: [")
        lines += [f"      {json.dumps(photo)}," for photo in photos]
        lines.append("    ],")
        lines.append("  },")
    lines += ["};", ""]
    with open(MANIFEST_PATH, "w") as manifest:
        manifest.write("\n".join(lines))


def main():
    with open(CONFIG_PATH) as f:
        config = json.load(f)
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    pub = Publisher(config)
    for group in config["groups"]:
        collect_group(pub, group)
    collect_outfits(pub)
    not_removed = remove_stale(pub)
    write_manifest(pub)

    for page_slug in sorted(pub.pages):
        page = pub.pages[page_slug]
        filled = sum(1 for c in page["categories"] if any(p["category"] == c for p in page["photos"]))
        print(f"{page_slug}: {len(page['photos'])} photos, {filled}/{len(page['categories'])} item types filled")
    if not_removed:
        print(f"Could not delete {len(not_removed)} outdated file(s); remove them by hand:")
        for path in not_removed:
            print("  " + path)


if __name__ == "__main__":
    main()
