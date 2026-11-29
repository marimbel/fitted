#!/usr/bin/env python3
"""
fetch_inspiration_images.py

Automatically finds clothing photos on the web and files them into the
Inspiration folders, one folder per group / item type / gender:

    inspiration/<Group>/<Item type>/<Feminine_|Masculine_><item-type>/web_<id>.jpg
    e.g. inspiration/Quiet Luxury/Coats/Feminine_coats/web_3f9a1c2b.jpg

The groups and their item types come from scripts/inspiration_groups.json.
After fetching, publish them to the site with:

    python3 scripts/build_inspiration_photos.py

SEARCH PROVIDERS (pick with --provider, default "auto"):
  google     Google Images results via SerpApi (serpapi.com). Free plan:
             250 searches/month, 50/hour. Set the SERPAPI_KEY environment
             variable. One search per folder (~100 images to pick from).
  brave      General web image search (Brave Search API). Needs a free
             API key from https://api-dashboard.search.brave.com, set as
             the BRAVE_API_KEY environment variable.
  openverse  Openly licensed images gathered from across the web
             (Openverse API, run by WordPress). No key needed.
  auto       google if SERPAPI_KEY is set, else brave if BRAVE_API_KEY is
             set, otherwise openverse.

  Images found by general web search usually belong to whoever took
  them. Every download is logged with its source page in a _sources.json
  file next to it, so any photo can be traced, credited or removed
  later. Openverse only returns Creative Commons / public-domain images.

TOP-UP, NOT OVERWRITE: a folder that already holds --per-folder photos
(e.g. your hand-picked Fall photos) is skipped, and a folder with fewer
is only topped up. So re-running is safe, and a run cut short by a rate
limit just continues where it stopped.

Examples (run from the repo root):
    python3 scripts/fetch_inspiration_images.py --dry-run
    python3 scripts/fetch_inspiration_images.py --groups "Quiet Luxury" Streetwear
    BRAVE_API_KEY=xxxx python3 scripts/fetch_inspiration_images.py --per-folder 40

Searches look like "Bohemian style dresses for women" -- the wording is
query_template in inspiration_groups.json. Groups with "fetch": false
(the seasons) are only searched if you name them with --groups.

Requires Pillow and certifi (pip install Pillow certifi); everything else
is built in. certifi supplies HTTPS certificates, which python.org's macOS
Python doesn't have by default.
"""
import argparse
import hashlib
import io
import json
import os
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from PIL import Image

CONFIG_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "inspiration_groups.json")
INSPIRATION_DIR = "inspiration"
USER_AGENT = "FittedInspirationFetcher/1.0 (CS651 student project)"
DOWNLOAD_USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
)
MIN_WIDTH = 400  # skip thumbnails and icons
MAX_BYTES = 15 * 1024 * 1024

# Base URLs can be overridden (used by the automated test with a fake server).
SERPAPI_URL = os.environ.get("FITTED_SERPAPI_URL", "https://serpapi.com/search.json")
BRAVE_URL = os.environ.get("FITTED_BRAVE_URL", "https://api.search.brave.com/res/v1/images/search")
OPENVERSE_URL = os.environ.get("FITTED_OPENVERSE_URL", "https://api.openverse.org/v1/images/")


class RateLimited(Exception):
    """The search API said 'too many requests' -- stop and resume later."""


# --------------------------------------------------------------------------
# Small helpers
# --------------------------------------------------------------------------

def slug(text):
    return "-".join("".join(ch if ch.isalnum() else " " for ch in text.lower()).split())


def clean(name):
    return " ".join(name.split())


def make_ssl_context():
    """Python from python.org on macOS ships without trusted certificates,
    so every HTTPS request fails with CERTIFICATE_VERIFY_FAILED. If the
    `certifi` package is installed (pip install certifi), use its
    up-to-date certificate bundle; otherwise use the system default."""
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


SSL_CONTEXT = make_ssl_context()


def http_get(url, headers=None, timeout=20):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, **(headers or {})})
    with urllib.request.urlopen(request, timeout=timeout, context=SSL_CONTEXT) as response:
        return response.read(MAX_BYTES + 1), response.headers.get("Content-Type", "")


def get_json(url, headers=None, attempts=2):
    for attempt in range(attempts):
        try:
            body, _ = http_get(url, headers, timeout=45)
            return json.loads(body.decode("utf-8"))
        except urllib.error.HTTPError as err:
            if err.code == 429:
                raise RateLimited(url) from err
            raise
        except (TimeoutError, urllib.error.URLError, ConnectionError):
            if attempt == attempts - 1:
                raise
            time.sleep(3)  # brief pause, then try the same search once more


# --------------------------------------------------------------------------
# Search providers -- each returns a list of candidate dicts:
#   {"image_url", "page_url", "title", "creator", "license", "width", "height"}
# --------------------------------------------------------------------------

def search_serpapi(query, count, api_key, page=1):
    """Google Images results via SerpApi (~100 images per search)."""
    params = urllib.parse.urlencode({
        "engine": "google_images", "q": query, "safe": "active",
        "ijn": page - 1, "api_key": api_key,
    })
    data = get_json(f"{SERPAPI_URL}?{params}")
    if data.get("error"):
        message = data["error"]
        if "run out of searches" in message.lower() or "hourly" in message.lower():
            raise RateLimited(message)
        if "no results" in message.lower():
            return []
        raise RuntimeError(message)
    candidates = []
    for result in data.get("images_results", []):
        image_url = result.get("original") or result.get("thumbnail")
        if not image_url:
            continue
        candidates.append({
            "image_url": image_url,
            "page_url": result.get("link", ""),
            "title": result.get("title", ""),
            "creator": result.get("source", ""),
            "license": "unknown (Google Images result)",
            "width": result.get("original_width"),
            "height": result.get("original_height"),
        })
    return candidates


def search_brave(query, count, api_key, page=1):
    if page > 1:
        return []  # one request already returns up to 100 results
    params = urllib.parse.urlencode({"q": query, "count": min(max(count, 20), 100), "safesearch": "strict"})
    data = get_json(f"{BRAVE_URL}?{params}", {"Accept": "application/json", "X-Subscription-Token": api_key})
    candidates = []
    for result in data.get("results", []):
        props = result.get("properties") or {}
        image_url = props.get("url") or (result.get("thumbnail") or {}).get("src")
        if not image_url:
            continue
        candidates.append({
            "image_url": image_url,
            "page_url": result.get("url", ""),
            "title": result.get("title", ""),
            "creator": result.get("source", ""),
            "license": "unknown (general web result)",
            "width": props.get("width"),
            "height": props.get("height"),
        })
    return candidates


def search_openverse(query, count, page=1):
    # Anonymous Openverse requests return at most 20 results per page, so
    # the main loop asks for further pages until a folder is full.
    params = urllib.parse.urlencode({"q": query, "page_size": 20, "page": page, "mature": "false"})
    data = get_json(f"{OPENVERSE_URL}?{params}")
    candidates = []
    for result in data.get("results", []):
        if not result.get("url"):
            continue
        license_name = f"CC {result.get('license', '').upper()} {result.get('license_version', '')}".strip()
        candidates.append({
            "image_url": result["url"],
            "page_url": result.get("foreign_landing_url", ""),
            "title": result.get("title", ""),
            "creator": result.get("creator", ""),
            "license": license_name,
            "width": result.get("width"),
            "height": result.get("height"),
        })
    return candidates


# --------------------------------------------------------------------------
# Folders
# --------------------------------------------------------------------------

def find_or_make_dir(parent, wanted_name):
    """Reuse an existing folder whose name matches ignoring stray spaces /
    case (e.g. 'Shoes ' or 'fall'), otherwise create it."""
    os.makedirs(parent, exist_ok=True)
    for name in os.listdir(parent):
        if clean(name).lower() == clean(wanted_name).lower() and os.path.isdir(os.path.join(parent, name)):
            return os.path.join(parent, name)
    path = os.path.join(parent, wanted_name)
    os.makedirs(path, exist_ok=True)
    return path


def gender_dir(category_dir, gender, category):
    """Existing Feminine_*/Masculine_* folder if there is one, else a new one."""
    prefix = "feminine" if gender == "Women" else "masculine"
    for name in sorted(os.listdir(category_dir)):
        if name.lower().startswith(prefix) and os.path.isdir(os.path.join(category_dir, name)):
            return os.path.join(category_dir, name)
    path = os.path.join(category_dir, f"{prefix.title()}_{slug(category)}")
    os.makedirs(path, exist_ok=True)
    return path


def existing_photos(folder):
    return [n for n in os.listdir(folder) if not n.startswith((".", "_")) and os.path.isfile(os.path.join(folder, n))]


def load_sources(folder):
    path = os.path.join(folder, "_sources.json")
    if os.path.exists(path):
        with open(path) as f:
            return json.load(f)
    return []


def save_sources(folder, sources):
    with open(os.path.join(folder, "_sources.json"), "w") as f:
        json.dump(sources, f, indent=2)


def index_existing():
    hashes, urls = set(), set()
    if not os.path.isdir(INSPIRATION_DIR):
        return hashes, urls
    for root, _dirs, files in os.walk(INSPIRATION_DIR):
        for name in files:
            path = os.path.join(root, name)
            if name == "_sources.json":
                urls.update(entry.get("image_url") for entry in load_sources(root))
            elif not name.startswith((".", "_")):
                with open(path, "rb") as f:
                    hashes.add(hashlib.md5(f.read()).hexdigest())
    return hashes, urls


# --------------------------------------------------------------------------
# Download + validate one candidate
# --------------------------------------------------------------------------

def download_image(candidate):
    """Returns (bytes, extension) for a usable photo, or None."""
    width = candidate.get("width")
    if isinstance(width, int) and width and width < MIN_WIDTH:
        return None
    try:
        body, content_type = http_get(candidate["image_url"], {"User-Agent": DOWNLOAD_USER_AGENT}, timeout=10)
    except Exception:
        return None
    if len(body) > MAX_BYTES or (content_type and not content_type.startswith("image/")):
        return None
    try:
        image = Image.open(io.BytesIO(body))
        image.load()
    except Exception:
        return None
    if image.width < MIN_WIDTH or image.height < MIN_WIDTH * 0.75:
        return None
    ext = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp", "AVIF": "avif"}.get(image.format, "jpg")
    return body, ext


# --------------------------------------------------------------------------
# Main loop
# --------------------------------------------------------------------------

_last_search = [0.0]


def wait_for_next_search(min_gap):
    """Keep searches at least `min_gap` seconds apart, counting the time
    already spent downloading -- so fast folders don't wait twice."""
    remaining = min_gap - (time.monotonic() - _last_search[0])
    if remaining > 0:
        time.sleep(remaining)
    _last_search[0] = time.monotonic()


def build_jobs(config, only_groups):
    """One job per group / item type / gender, e.g.
    ("Bohemian", "Dresses", "Women", "Bohemian style dresses for women")."""
    women_only = set(config.get("women_only", []))
    men_words = config.get("men_item_words", {})
    template = config.get("query_template", "{style} style {item} for {gender}")
    wanted = {g.lower() for g in only_groups} if only_groups else None
    for group in config["groups"]:
        named = wanted and (group["title"].lower() in wanted or group["folder"].lower() in wanted)
        if wanted and not named:
            continue
        if not group.get("fetch", True) and not named:
            continue  # e.g. the seasons: hand-picked photos only
        for category in group["categories"]:
            genders = ["Women"] if category in women_only else ["Women", "Men"]
            for gender in genders:
                item = category
                if gender == "Men":
                    item = men_words.get(category, category)
                query = template.format(
                    style=group.get("query", group["title"]),
                    item=item.lower().replace("&", "and"),
                    gender=gender.lower(),
                )
                yield group, category, gender, query


def main():
    parser = argparse.ArgumentParser(description="Fetch web photos into the Inspiration folders.")
    parser.add_argument("--provider", choices=["auto", "google", "brave", "openverse"], default="auto")
    parser.add_argument("--per-folder", type=int, default=30, help="photos wanted per group/item type/gender (default 30)")
    parser.add_argument("--max-pages", type=int, default=None,
                        help="result pages to try per folder (default: 1 for google, since each page uses a search; 6 otherwise)")
    parser.add_argument("--groups", nargs="*", help="only these groups, e.g. --groups Fall \"Quiet Luxury\"")
    parser.add_argument("--dry-run", action="store_true", help="show what would be searched, download nothing")
    parser.add_argument("--delay", type=float, default=None,
                        help="seconds between searches (default: 73 for google to stay under SerpApi's free 50/hour, else 1.1)")
    args = parser.parse_args()

    with open(CONFIG_PATH) as f:
        config = json.load(f)

    serpapi_key = os.environ.get("SERPAPI_KEY", "").strip()
    brave_key = os.environ.get("BRAVE_API_KEY", "").strip()
    provider = args.provider
    if provider == "auto":
        provider = "google" if serpapi_key else "brave" if brave_key else "openverse"
    if provider == "google" and not serpapi_key:
        sys.exit("--provider google needs a SERPAPI_KEY environment variable (free key: serpapi.com/users/sign_up)")
    if provider == "brave" and not brave_key:
        sys.exit("--provider brave needs a BRAVE_API_KEY environment variable (free key: api-dashboard.search.brave.com)")
    api_key = serpapi_key if provider == "google" else brave_key
    if args.max_pages is None:
        args.max_pages = 1 if provider == "google" else 6
    if args.delay is None:
        args.delay = 73.0 if provider == "google" else 1.1
    if provider == "google" and not args.dry_run:
        print("Google Images via SerpApi: one search per folder, about 73 s apart (free plan: 50/hour).")
    print(f"Provider: {provider}   photos per folder: {args.per_folder}{'   (dry run)' if args.dry_run else ''}")

    # Every photo and source URL already anywhere under inspiration/, so a
    # photo is never saved twice -- not even into two different groups.
    seen_hashes, seen_urls = index_existing()
    totals = {"searched": 0, "saved": 0, "skipped_full": 0}

    for group, category, gender, query in build_jobs(config, args.groups):
        group_dir = find_or_make_dir(INSPIRATION_DIR, group["folder"])
        category_dir = find_or_make_dir(group_dir, category)
        folder = gender_dir(category_dir, gender, category)
        have = existing_photos(folder)
        need = args.per_folder - len(have)
        label = f"{group['title']} / {category} / {gender}"
        if need <= 0:
            totals["skipped_full"] += 1
            continue
        if args.dry_run:
            print(f"  would search: {query!r} -> {label} (needs {need})")
            continue

        sources = load_sources(folder)

        saved = 0
        stopped = False
        for page in range(1, args.max_pages + 1):
            try:
                if provider == "google":
                    candidates = search_serpapi(query, need * 3, api_key, page)
                elif provider == "brave":
                    candidates = search_brave(query, need * 3, api_key, page)
                else:
                    candidates = search_openverse(query, need * 3, page)
            except RateLimited:
                stopped = True
                break
            except Exception as err:
                if "CERTIFICATE_VERIFY_FAILED" in str(err):
                    sys.exit(
                        "\nHTTPS certificates aren't set up for this Python. Fix it with:\n"
                        "    python3 -m pip install certifi\n"
                        "then run this script again."
                    )
                if page == 1:
                    print(f"  {label}: search failed ({err}); skipping")
                break  # later pages past the end can 400 -- that's fine
            totals["searched"] += 1
            if not candidates:
                break

            # Download candidates 16 at a time (most of the run time is
            # waiting on other sites), then keep the first good ones in
            # search-result order until the folder is full.
            fresh = [c for c in candidates if c["image_url"] not in seen_urls]
            seen_urls.update(c["image_url"] for c in fresh)
            with ThreadPoolExecutor(max_workers=16) as pool:
                results = list(pool.map(download_image, fresh[: need * 3]))
            for candidate, result in zip(fresh, results):
                if saved >= need:
                    break
                if not result:
                    continue
                body, ext = result
                digest = hashlib.md5(body).hexdigest()
                if digest in seen_hashes:
                    continue
                seen_hashes.add(digest)
                file_name = f"web_{digest[:10]}.{ext}"
                with open(os.path.join(folder, file_name), "wb") as f:
                    f.write(body)
                sources.append({"file": file_name, "provider": provider, "query": query, **candidate})
                saved += 1
            if saved >= need:
                break
            wait_for_next_search(args.delay)

        save_sources(folder, sources)
        totals["saved"] += saved
        print(f"  {label}: saved {saved} (now {len(have) + saved})")
        if stopped:
            print(f"\nThe {provider} API is rate-limiting us. Saved so far is kept -- re-run later to continue.")
            break
        wait_for_next_search(args.delay)

    print(
        f"\nDone: {totals['saved']} photos saved from {totals['searched']} searches; "
        f"{totals['skipped_full']} folders already full."
    )
    if totals["saved"]:
        print("Next: python3 scripts/build_inspiration_photos.py   (publishes them to the site)")


if __name__ == "__main__":
    main()
