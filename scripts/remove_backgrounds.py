#!/usr/bin/env python3
"""
remove_backgrounds.py

Gives Inspiration photos a clean lookbook look: removes each photo's
background, keeps the person + outfit (or the product, for shoe/bag
shots), and places it on Fitted's cream color, framed consistently at the
same 3:4 shape as the tiles.

    original photo  ->  [rembg segmentation]  ->  cutout on cream, 3:4

Results go to a cache folder, inspiration_cutouts/<md5 of photo>.jpg (raw
side, git-ignored). scripts/build_inspiration_photos.py automatically uses
a photo's cutout when one exists, so the flow is:

    python3 scripts/remove_backgrounds.py            # slow, once per photo
    python3 scripts/build_inspiration_photos.py      # fast, publishes

Safe to stop and re-run: photos that already have a cutout are skipped.
A cutout is NOT used (the original stays) when the model finds almost
nothing (<4% of the frame) or almost everything (>96%), which usually
means segmentation failed.

Setup (once):  pip install "rembg[cpu]"
The first run downloads the segmentation model (~170 MB).

Examples (run from the repo root):
    python3 scripts/remove_backgrounds.py --groups "Quiet Luxury" Tailored
    python3 scripts/remove_backgrounds.py --limit 20       # try a few first
    python3 scripts/remove_backgrounds.py --model u2net_human_seg
"""
import argparse
import hashlib
import json
import os
import sys
import time

from PIL import Image, ImageOps

CONFIG_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "inspiration_groups.json")
SOURCE_DIR = "inspiration"
OUTFIT_DIRS = ["LookAgentBuilder/business_casual", "LookAgentBuilder/streetwear"]
CACHE_DIR = "inspiration_cutouts"
CREAM = (239, 238, 233)     # --color-bg-alt (#EFEEE9)
OUT_SIZE = (600, 800)       # 3:4, same as the published tiles
PADDING = 0.06              # space around the subject, as a share of the frame
MIN_COVER, MAX_COVER = 0.04, 0.96


def digest_of(path):
    with open(path, "rb") as f:
        return hashlib.md5(f.read()).hexdigest()


def cache_path(digest):
    return os.path.join(CACHE_DIR, digest + ".jpg")


def frame_on_cream(rgba):
    """Crop to the subject, then center it on a 3:4 cream canvas."""
    alpha = rgba.getchannel("A")
    box = alpha.point(lambda a: 255 if a > 24 else 0).getbbox()
    if not box:
        return None, 0.0
    cover = sum(alpha.point(lambda a: 1 if a > 24 else 0).getdata()) / (rgba.width * rgba.height)
    subject = rgba.crop(box)
    target_w, target_h = OUT_SIZE
    inner_w, inner_h = int(target_w * (1 - 2 * PADDING)), int(target_h * (1 - 2 * PADDING))
    scale = min(inner_w / subject.width, inner_h / subject.height)
    subject = subject.resize((max(1, int(subject.width * scale)), max(1, int(subject.height * scale))), Image.LANCZOS)
    canvas = Image.new("RGB", OUT_SIZE, CREAM)
    x = (target_w - subject.width) // 2
    y = target_h - int(target_h * PADDING) - subject.height  # stand on the bottom edge, like a lookbook
    canvas.paste(subject, (x, max(0, y)), subject)
    return canvas, cover


def find_photos(only_groups):
    with open(CONFIG_PATH) as f:
        groups = json.load(f)["groups"]
    wanted = {g.lower() for g in only_groups} if only_groups else None
    tops = []
    for g in groups:
        if wanted and g["title"].lower() not in wanted and g["folder"].lower() not in wanted:
            continue
        tops.append(os.path.join(SOURCE_DIR, g["folder"]))
    if not wanted or {"tailored", "streetwear"} & wanted:
        tops += OUTFIT_DIRS
    for top in tops:
        for root, dirs, files in os.walk(top):
            dirs[:] = sorted(d for d in dirs if not d.startswith(("_", ".")))
            for name in sorted(files):
                if not name.startswith((".", "_")):
                    yield os.path.join(root, name)


def make_remover(model_name):
    try:
        from rembg import new_session, remove
    except ImportError:
        sys.exit('rembg isn\'t installed. Run:  python3 -m pip install "rembg[cpu]"')
    session = new_session(model_name)
    return lambda image: remove(image, session=session)


def main():
    parser = argparse.ArgumentParser(description="Cut out Inspiration photos onto Fitted's cream background.")
    parser.add_argument("--groups", nargs="*", help='only these groups, e.g. --groups "Quiet Luxury" Tailored')
    parser.add_argument("--model", default="isnet-general-use",
                        help="rembg model: isnet-general-use (people + products, default) or u2net_human_seg (people only)")
    parser.add_argument("--limit", type=int, default=0, help="stop after this many new cutouts (to try it out)")
    args = parser.parse_args()

    os.makedirs(CACHE_DIR, exist_ok=True)
    photos = list(find_photos(args.groups))
    todo = []
    for path in photos:
        d = digest_of(path)
        if not os.path.exists(cache_path(d)) and not os.path.exists(cache_path(d) + ".skip"):
            todo.append((path, d))
    if args.limit:
        todo = todo[: args.limit]
    print(f"{len(photos)} photos, {len(photos) - len(todo)} already done, {len(todo)} to process")
    if not todo:
        return

    remove_bg = make_remover(args.model)
    made = kept = 0
    start = time.time()
    for i, (path, d) in enumerate(todo, 1):
        try:
            image = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
            image.thumbnail((1200, 1200))  # plenty for a 600x800 result, much faster
            framed, cover = frame_on_cream(remove_bg(image).convert("RGBA"))
        except Exception as err:
            print(f"  skipped {path}: {err}")
            continue
        if framed is None or not (MIN_COVER <= cover <= MAX_COVER):
            open(cache_path(d) + ".skip", "w").close()  # remember: keep the original
            kept += 1
        else:
            framed.save(cache_path(d), "JPEG", quality=86, optimize=True)
            made += 1
        if i % 25 == 0 or i == len(todo):
            rate = (time.time() - start) / i
            print(f"  {i}/{len(todo)}  ({made} cutouts, {kept} kept original)  ~{rate * (len(todo) - i) / 60:.0f} min left")
    print(f"\nDone: {made} cutouts made, {kept} photos keep their original background.")
    print("Next: python3 scripts/build_inspiration_photos.py   (publishes them)")


if __name__ == "__main__":
    main()
