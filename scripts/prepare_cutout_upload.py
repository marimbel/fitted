#!/usr/bin/env python3
"""
prepare_cutout_upload.py

Packs the Inspiration photos that still need background removal into one
compact folder for Google Colab (scripts/colab_remove_backgrounds.ipynb),
where a free GPU does the work in minutes instead of hours on a laptop.

Each photo is shrunk to at most 1100 px (the model works at ~1024 px
anyway) and saved as cutout_upload/<md5 of the ORIGINAL file>.jpg -- the
same key build_inspiration_photos.py uses to find a photo's cutout, so
the results drop straight into inspiration_cutouts/.

    python3 scripts/prepare_cutout_upload.py      # then zip cutout_upload/

Photos that already have a cutout (or a .skip marker) are left out, so it
is safe to re-run after a partial batch.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from remove_backgrounds import CACHE_DIR, cache_path, digest_of, find_photos  # noqa: E402

from PIL import Image, ImageOps  # noqa: E402

UPLOAD_DIR = "cutout_upload"
MAX_SIDE = 1100


def main():
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    os.makedirs(CACHE_DIR, exist_ok=True)
    added = skipped = 0
    for path in find_photos(None):
        digest = digest_of(path)
        target = os.path.join(UPLOAD_DIR, digest + ".jpg")
        if os.path.exists(target) or os.path.exists(cache_path(digest)) or os.path.exists(cache_path(digest) + ".skip"):
            skipped += 1
            continue
        try:
            image = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
        except Exception:
            continue
        image.thumbnail((MAX_SIDE, MAX_SIDE))
        image.save(target, "JPEG", quality=88)
        added += 1
    print(f"{added} photos packed into {UPLOAD_DIR}/ ({skipped} already done or packed)")


if __name__ == "__main__":
    main()
