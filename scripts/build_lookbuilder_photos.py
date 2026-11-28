#!/usr/bin/env python3
"""
build_lookbuilder_photos.py

Turns the raw example photos in LookAgentBuilder/ into what the
LookBuilder popup (frontend/src/components/LookBuilderModal.jsx)
actually loads:

  1. web-sized JPEGs in frontend/public/images/lookbuilder/
     (the originals are a mix of JPEG / WebP / AVIF files, some named
     .jpeg whatever they really are, and some are 2000px+ wide -- far
     bigger than a comparison tile needs), and
  2. frontend/src/data/lookBuilderPhotos.js, the list of those photos
     tagged with the gender + style each one represents.

The tags come from the FOLDER a photo sits in. Both layouts work:

  Nested (current):  LookAgentBuilder/coastal/Coastal_feminine/x.webp
                       -> style "Coastal",  gender "Women"
                     LookAgentBuilder/business_casual/businesscasual_masculine/x.jpeg
                       -> style "Business Casual", gender "Men"
  Flat (older):      LookAgentBuilder/streetwear men/x.jpeg
                       -> style "Streetwear", gender "Men"

The gender is read from the photo's own folder name ("_masculine" /
"_feminine", or a trailing "men" / "women"); the style is the rest of
that name. A folder with neither is treated as "Unisex".

The same photo saved in two folders (e.g. the old "streetwear men/" and
the new "streetwear/streetwear_masculine/") is only published once:
files are compared by content, and nested folders win over flat ones.

To add photos: drop them in a folder following the layout above, then
re-run this script from the repo root:

    python3 scripts/build_lookbuilder_photos.py

Requires Pillow (pip install Pillow).
"""
import hashlib
import json
import os

from PIL import Image, ImageOps

SOURCE_DIR = "LookAgentBuilder"
OUTPUT_DIR = "frontend/public/images/lookbuilder"
MANIFEST_PATH = "frontend/src/data/lookBuilderPhotos.js"
MAX_SIZE = (700, 1100)  # a comparison tile never needs more than this

# Folder names are typed by hand, with or without spaces/underscores --
# these are the display names for the styles seen so far. Keys are the
# folder's style words with spaces, underscores and dashes removed,
# lower-cased. Anything not listed falls back to the words title-cased.
STYLE_NAMES = {
    "accessories": "Accessories",
    "avantgarde": "Avant-Garde",
    "bohemian": "Bohemian",
    "businesscasual": "Business Casual",
    "casual": "Casual",
    "coastal": "Coastal",
    "edgy": "Edgy",
    "fall": "Fall",
    "luxury": "Luxury",
    "minimalism": "Minimalist",
    "romantic": "Romantic",
    "shoes": "Shoes",
    "spring": "Spring",
    "streetwear": "Streetwear",
    "summer": "Summer",
    "swimwear": "Swimwear",
    "tailor": "Tailored",
    "winter": "Winter",
}


def compact(text):
    """'Business_Casual men' -> 'businesscasualmen'."""
    return "".join(ch for ch in text.lower() if ch.isalnum())


def parse_folder(folder_name):
    """Folder name -> (style display name, gender, style key).

    'Coastal_feminine' -> ('Coastal', 'Women', 'coastal')
    'streetwear men'   -> ('Streetwear', 'Men', 'streetwear')
    """
    key = compact(folder_name)
    # Longer words first: "feminine"/"women" also end in "masculine"/"men"
    # look-alikes, so check them before their shorter cousins.
    for suffix, gender in (
        ("feminine", "Women"),
        ("masculine", "Men"),
        ("women", "Women"),
        ("men", "Men"),
    ):
        if key.endswith(suffix) and len(key) > len(suffix):
            style_key = key[: -len(suffix)]
            break
    else:
        gender, style_key = "Unisex", key
    style = STYLE_NAMES.get(style_key, style_key.title())
    return style, gender, style_key


def find_photos():
    """Every candidate file under SOURCE_DIR, deepest folders first so a
    nested copy of a photo is the one kept when it also exists flat."""
    paths = []
    for root, dirs, files in os.walk(SOURCE_DIR):
        dirs[:] = [d for d in dirs if not d.startswith(("_", "."))]
        for name in files:
            if not name.startswith((".", "_")):
                paths.append(os.path.join(root, name))
    return sorted(paths, key=lambda p: (-p.count(os.sep), p.lower()))


def main():
    os.makedirs(OUTPUT_DIR, exist_ok=True)

    photos = []
    seen_hashes = set()
    skipped_duplicates = 0
    for path in find_photos():
        with open(path, "rb") as source:
            digest = hashlib.md5(source.read()).hexdigest()
        if digest in seen_hashes:
            skipped_duplicates += 1
            continue
        try:
            image = Image.open(path)
            image.load()
        except Exception:
            continue  # not an image (.DS_Store etc.)
        seen_hashes.add(digest)

        folder_name = os.path.basename(os.path.dirname(path))
        style, gender, style_key = parse_folder(folder_name)
        base_name = compact(os.path.splitext(os.path.basename(path))[0])
        # style + gender + file name keeps two photos with the same file
        # name in different folders from overwriting each other.
        photo_id = f"{style_key}-{gender.lower()}-{base_name}"

        image = ImageOps.exif_transpose(image).convert("RGB")
        image.thumbnail(MAX_SIZE)
        image.save(os.path.join(OUTPUT_DIR, photo_id + ".jpg"), "JPEG", quality=82, optimize=True)

        photos.append(
            {"id": photo_id, "src": f"/images/lookbuilder/{photo_id}.jpg", "gender": gender, "style": style}
        )

    photos.sort(key=lambda p: p["id"])

    # Remove published photos whose source was deleted or renamed, so
    # they don't linger in the site. If the OS won't allow deleting
    # (e.g. a sandboxed shell), just report them.
    current = {p["id"] + ".jpg" for p in photos}
    stale = sorted(f for f in os.listdir(OUTPUT_DIR) if f not in current and not f.startswith("."))
    not_removed = []
    for name in stale:
        try:
            os.remove(os.path.join(OUTPUT_DIR, name))
        except OSError:
            not_removed.append(name)

    lines = [
        "/**",
        " * lookBuilderPhotos.js",
        " *",
        " * GENERATED by scripts/build_lookbuilder_photos.py from the example",
        " * photos in LookAgentBuilder/ -- re-run that script instead of editing",
        " * this file by hand. Each entry is one photo the LookBuilder popup",
        " * (components/LookBuilderModal.jsx) can show in a \"which do you",
        " * prefer\" round, tagged with the gender and style its folder names.",
        " */",
        "export const LOOKBUILDER_PHOTOS = [",
    ]
    lines += [f"  {json.dumps(photo)}," for photo in photos]
    lines += ["];", ""]
    with open(MANIFEST_PATH, "w") as manifest:
        manifest.write("\n".join(lines))

    print(f"{len(photos)} photos -> {OUTPUT_DIR} ({skipped_duplicates} duplicate copies skipped)")
    for style, gender in sorted({(p["style"], p["gender"]) for p in photos}):
        count = sum(1 for p in photos if p["style"] == style and p["gender"] == gender)
        print(f"  {style} / {gender}: {count}")
    if not_removed:
        print(f"Could not delete {len(not_removed)} outdated file(s) in {OUTPUT_DIR}; remove them by hand:")
        for name in not_removed:
            print("  " + name)


if __name__ == "__main__":
    main()
