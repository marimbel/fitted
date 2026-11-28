#!/usr/bin/env python3
"""
build_inspiration_photos.py

Turns raw photos into what the Inspiration (Look Book) page's detail
views load:

  1. web-sized JPEGs in frontend/public/images/inspiration/<page>/, and
  2. frontend/public/js/inspirationPhotos.js, which defines
       window.INSPIRATION_PHOTOS = {
         fall: { categories: ["Tops", ...], photos: [ {src, category, gender}, ... ] },
         ...
       }
     for public/js/inspiration.js to read.

SEASON pages come from inspiration/<Season>/<Item type>/...
    inspiration/Fall/Tops/Feminine_tops/x.webp   -> fall, "Tops", Women
    inspiration/Fall/Tops/Masculine_tops/x.webp  -> fall, "Tops", Men
    inspiration/Fall/Tops/Unisex_tops/x.webp     -> fall, "Tops", Unisex
    inspiration/spring/Light Outerwear/Blazers/x -> spring, "Light Outerwear", Unisex
  Every item-type folder becomes a section on the season's page, even
  while it is still empty (the page then says "coming soon" there), so
  the page's layout always mirrors the folders.

STYLE pages (Shop by Style) come from the LookBuilder example photos
listed in STYLE_PAGES below -- whole outfits, so they have one section,
split only by Women / Men.

To add photos: drop them into the right folder, then re-run from the
repo root:

    python3 scripts/build_inspiration_photos.py

Requires Pillow (pip install Pillow).
"""
import hashlib
import json
import os

from PIL import Image, ImageOps

SEASON_SOURCE = "inspiration"
OUTPUT_DIR = "frontend/public/images/inspiration"
MANIFEST_PATH = "frontend/public/js/inspirationPhotos.js"
MAX_SIZE = (600, 800)  # gallery tiles are 3:4 and at most ~400px wide

# Style page slug -> folders of outfit photos (gender read from each
# sub-folder's name: *_masculine / *_feminine / "... men" / "... women").
STYLE_PAGES = {
    "business-casual": ["LookAgentBuilder/business_casual"],
    "streetwear": ["LookAgentBuilder/streetwear"],
}
STYLE_CATEGORY = "Looks"

# Item types are shown in this order (anything else goes after, A-Z).
CATEGORY_ORDER = [
    "Tops", "Sweaters", "Light Outerwear", "Jackets", "Outerwear", "Snow Wear",
    "Dresses", "Skirts", "Bottoms", "Pants", "Shorts", "Swimwear",
    "Shoes", "Footwear", "Accessories", "Looks",
]


def slug(text):
    """'Light Outerwear' -> 'light-outerwear'."""
    return "-".join("".join(ch if ch.isalnum() else " " for ch in text.lower()).split())


def clean(name):
    """Folder names sometimes end in a stray space ('Shoes ')."""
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


def category_sort_key(category):
    if category in CATEGORY_ORDER:
        return (CATEGORY_ORDER.index(category), "")
    return (len(CATEGORY_ORDER), category.lower())


class Publisher:
    """Resizes photos into OUTPUT_DIR/<page>/ and records them."""

    def __init__(self):
        self.pages = {}
        self.written = set()

    def page(self, page_slug):
        return self.pages.setdefault(page_slug, {"categories": set(), "photos": [], "hashes": set()})

    def add(self, page_slug, path, category, gender):
        page = self.page(page_slug)
        page["categories"].add(category)
        with open(path, "rb") as source:
            digest = hashlib.md5(source.read()).hexdigest()
        if digest in page["hashes"]:
            return  # the same photo saved twice on this page
        try:
            image = Image.open(path)
            image.load()
        except Exception:
            return  # not an image (.DS_Store etc.)
        page["hashes"].add(digest)

        base = slug(os.path.splitext(os.path.basename(path))[0])
        file_name = f"{slug(category)}-{gender.lower()}-{base}.jpg"
        out_dir = os.path.join(OUTPUT_DIR, page_slug)
        os.makedirs(out_dir, exist_ok=True)
        out_path = os.path.join(out_dir, file_name)
        if out_path in self.written:  # same file name in two folders
            file_name = f"{slug(category)}-{gender.lower()}-{base}-{digest[:6]}.jpg"
            out_path = os.path.join(out_dir, file_name)

        image = ImageOps.exif_transpose(image).convert("RGB")
        image.thumbnail(MAX_SIZE)
        image.save(out_path, "JPEG", quality=80, optimize=True)
        self.written.add(out_path)
        page["photos"].append(
            {"src": f"/images/inspiration/{page_slug}/{file_name}", "category": category, "gender": gender}
        )


def walk_files(top):
    for root, dirs, files in os.walk(top):
        dirs[:] = sorted(d for d in dirs if not d.startswith(("_", ".")))
        for name in sorted(files):
            if not name.startswith((".", "_")):
                yield root, os.path.join(root, name)


def collect_seasons(pub):
    if not os.path.isdir(SEASON_SOURCE):
        return
    for season_name in sorted(os.listdir(SEASON_SOURCE)):
        season_dir = os.path.join(SEASON_SOURCE, season_name)
        if not os.path.isdir(season_dir) or season_name.startswith((".", "_")):
            continue
        season = slug(season_name)
        page = pub.page(season)
        for category_name in os.listdir(season_dir):
            category_dir = os.path.join(season_dir, category_name)
            if not os.path.isdir(category_dir) or category_name.startswith((".", "_")):
                continue
            category = clean(category_name)
            page["categories"].add(category)  # empty folders still get a section
            for root, path in walk_files(category_dir):
                below = os.path.relpath(root, category_dir).split(os.sep)
                below = [] if below == ["."] else below
                pub.add(season, path, category, gender_from(list(reversed(below))))


def collect_styles(pub):
    for page_slug, folders in STYLE_PAGES.items():
        for folder in folders:
            for root, path in walk_files(folder):
                gender = gender_from([os.path.basename(root)])
                pub.add(page_slug, path, STYLE_CATEGORY, gender)


def remove_stale(pub):
    """Delete published photos whose source is gone. Only the per-page
    sub-folders are touched -- the hand-picked card images directly in
    images/inspiration/ are left alone."""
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


def write_manifest(pub):
    lines = [
        "/**",
        " * inspirationPhotos.js",
        " *",
        " * GENERATED by scripts/build_inspiration_photos.py -- re-run that",
        " * script instead of editing this file by hand. For each Inspiration",
        " * detail page (seasons and some styles): its item-type sections in",
        " * display order, and its photos tagged with item type and gender.",
        " * inspiration.js reads window.INSPIRATION_PHOTOS to build the page.",
        " */",
        "window.INSPIRATION_PHOTOS = {",
    ]
    for page_slug in sorted(pub.pages):
        page = pub.pages[page_slug]
        categories = sorted(page["categories"], key=category_sort_key)
        photos = sorted(
            page["photos"],
            key=lambda p: (category_sort_key(p["category"]), p["gender"], p["src"]),
        )
        lines.append(f"  {json.dumps(page_slug)}: {{")
        lines.append(f"    categories: {json.dumps(categories)},")
        lines.append("    photos: [")
        lines += [f"      {json.dumps(photo)}," for photo in photos]
        lines.append("    ],")
        lines.append("  },")
    lines += ["};", ""]
    with open(MANIFEST_PATH, "w") as manifest:
        manifest.write("\n".join(lines))


def main():
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    pub = Publisher()
    collect_seasons(pub)
    collect_styles(pub)
    not_removed = remove_stale(pub)
    write_manifest(pub)

    for page_slug in sorted(pub.pages):
        page = pub.pages[page_slug]
        print(f"{page_slug}: {len(page['photos'])} photos")
        for category in sorted(page["categories"], key=category_sort_key):
            counts = {g: sum(1 for p in page["photos"] if p["category"] == category and p["gender"] == g)
                      for g in ("Women", "Men", "Unisex")}
            summary = ", ".join(f"{g} {n}" for g, n in counts.items() if n) or "no photos yet"
            print(f"  {category}: {summary}")
    if not_removed:
        print(f"Could not delete {len(not_removed)} outdated file(s); remove them by hand:")
        for path in not_removed:
            print("  " + path)


if __name__ == "__main__":
    main()
