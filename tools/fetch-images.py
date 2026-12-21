#!/usr/bin/env python3
"""Fetch images for a Slide Atelier topic from Wikimedia Commons / Wikipedia API.

Usage:
    python tools/fetch-images.py --topic <topic-id> --queries "Query 1" "Query 2"
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import html
import json
import mimetypes
from pathlib import Path
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "assets"
USER_AGENT = "SlideAtelierImageFetcher/1.0 (https://github.com/slide-atelier; educational-slide-tool)"
ALLOWED_MIMES = {"image/jpeg", "image/png", "image/webp"}
MIME_TO_EXT = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}
RATE_LIMIT_SECONDS = 1.5


def sanitize_topic_id(topic: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]+", "-", topic.strip()).strip("-").lower()
    if not cleaned:
        raise ValueError(f"Invalid topic id: {topic!r}")
    return cleaned


def slugify_query(query: str, index: int = 0) -> str:
    ascii_slug = re.sub(r"[^a-zA-Z0-9]+", "-", query.lower()).strip("-")
    if not ascii_slug:
        ascii_slug = f"image-{index + 1:02d}"
    else:
        ascii_slug = ascii_slug[:48].strip("-")
    if index > 0:
        return f"{ascii_slug}-{index + 1}"
    return ascii_slug


def strip_html(raw: str | None) -> str:
    if not raw:
        return ""
    text = re.sub(r"<[^>]+>", " ", str(raw))
    text = html.unescape(text)
    return re.sub(r"\s+", " ", text).strip()


def api_get_json(base_url: str, params: dict[str, str | int]) -> dict:
    query_str = urllib.parse.urlencode(params)
    url = f"{base_url}?{query_str}"
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def download_binary(url: str) -> tuple[bytes, str]:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = resp.read()
        content_type = resp.headers.get("Content-Type", "").split(";")[0].strip().lower()
        return data, content_type


def search_commons(query: str, width: int, limit: int) -> list[dict]:
    data = api_get_json(
        "https://commons.wikimedia.org/w/api.php",
        {
            "action": "query",
            "generator": "search",
            "gsrnamespace": 6,
            "gsrsearch": query,
            "gsrlimit": max(6, limit * 4),
            "prop": "imageinfo",
            "iiprop": "url|extmetadata|mime|size",
            "iiurlwidth": width,
            "format": "json",
        },
    )
    pages = list((data.get("query") or {}).get("pages", {}).values())
    pages.sort(key=lambda p: p.get("index", 999))

    results: list[dict] = []
    for page in pages:
        infos = page.get("imageinfo") or []
        if not infos:
            continue
        info = infos[0]
        mime = (info.get("mime") or "").lower()
        if mime not in ALLOWED_MIMES:
            continue
        orig_w = info.get("width") or 0
        if orig_w and orig_w < 400:
            continue

        meta = info.get("extmetadata") or {}
        caption = (
            strip_html((meta.get("ImageDescription") or {}).get("value"))
            or strip_html((meta.get("ObjectName") or {}).get("value"))
            or strip_html(page.get("title", "").replace("File:", ""))
        )
        license_name = strip_html((meta.get("LicenseShortName") or {}).get("value"))
        author = strip_html((meta.get("Artist") or {}).get("value"))
        download_url = info.get("thumburl") or info.get("url")
        if not download_url:
            continue

        results.append(
            {
                "title": page.get("title", "").replace("File:", ""),
                "caption": caption[:240] if caption else query,
                "license": license_name,
                "author": author[:120] if author else "",
                "sourceUrl": info.get("descriptionurl") or info.get("url"),
                "downloadUrl": download_url,
                "mime": mime,
                "width": info.get("thumbwidth") or orig_w,
                "height": info.get("thumbheight") or info.get("height") or 0,
            }
        )
        if len(results) >= limit:
            break
    return results


def search_wikipedia(query: str, lang: str, width: int, limit: int) -> list[dict]:
    data = api_get_json(
        f"https://{lang}.wikipedia.org/w/api.php",
        {
            "action": "query",
            "generator": "search",
            "gsrsearch": query,
            "gsrlimit": max(5, limit * 3),
            "prop": "pageimages|info",
            "piprop": "thumbnail|original",
            "pithumbsize": width,
            "inprop": "url",
            "format": "json",
        },
    )
    pages = list((data.get("query") or {}).get("pages", {}).values())
    pages.sort(key=lambda p: p.get("index", 999))

    results: list[dict] = []
    for page in pages:
        thumb = page.get("thumbnail") or page.get("original")
        if not thumb or not thumb.get("source"):
            continue
        source_url = thumb["source"]
        guessed_mime, _ = mimetypes.guess_type(source_url)
        if guessed_mime and guessed_mime not in ALLOWED_MIMES:
            continue
        results.append(
            {
                "title": page.get("title", query),
                "caption": page.get("title", query),
                "license": "See source page",
                "author": "",
                "sourceUrl": page.get("fullurl") or source_url,
                "downloadUrl": source_url,
                "mime": guessed_mime or "image/jpeg",
                "width": thumb.get("width") or 0,
                "height": thumb.get("height") or 0,
            }
        )
        if len(results) >= limit:
            break
    return results


def determine_extension(url: str, response_mime: str, fallback_mime: str) -> str:
    if response_mime in MIME_TO_EXT:
        return MIME_TO_EXT[response_mime]
    if fallback_mime in MIME_TO_EXT:
        return MIME_TO_EXT[fallback_mime]
    parsed = urllib.parse.urlparse(url).path.lower()
    for ext in (".jpg", ".jpeg", ".png", ".webp"):
        if parsed.endswith(ext):
            return ".jpg" if ext == ".jpeg" else ext
    return ".jpg"


def load_existing_manifest(manifest_path: Path) -> list[dict]:
    if not manifest_path.exists():
        return []
    try:
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
        if isinstance(data, dict) and isinstance(data.get("items"), list):
            return data["items"]
    except (OSError, json.JSONDecodeError):
        pass
    return []


def fetch_for_topic(
    topic_id: str,
    queries: list[str],
    limit: int = 1,
    width: int = 1280,
    lang: str = "en",
    delay: float = RATE_LIMIT_SECONDS,
) -> int:
    topic_dir = ASSETS_DIR / topic_id
    topic_dir.mkdir(parents=True, exist_ok=True)
    manifest_path = topic_dir / "manifest.json"

    existing_items = load_existing_manifest(manifest_path)
    items_by_path: dict[str, dict] = {
        item["path"]: item for item in existing_items if isinstance(item, dict) and item.get("path")
    }
    sleep_sec = max(RATE_LIMIT_SECONDS, delay)
    downloaded_count = 0

    for q_idx, query in enumerate(queries):
        if q_idx > 0:
            time.sleep(sleep_sec)

        print(f"[search] Query: {query!r}")
        candidates: list[dict] = []
        try:
            candidates = search_commons(query, width=width, limit=limit)
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as err:
            print(f"[warn] Commons search failed for {query!r}: {err}", file=sys.stderr)

        if not candidates:
            time.sleep(sleep_sec)
            try:
                candidates = search_wikipedia(query, lang=lang, width=width, limit=limit)
            except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as err:
                print(f"[warn] Wikipedia search failed for {query!r}: {err}", file=sys.stderr)

        if not candidates:
            print(f"[miss] No suitable image found for {query!r}")
            continue

        for c_idx, cand in enumerate(candidates):
            time.sleep(sleep_sec)
            try:
                binary, resp_mime = download_binary(cand["downloadUrl"])
            except (urllib.error.URLError, TimeoutError) as err:
                print(f"[warn] Download failed ({cand['downloadUrl']}): {err}", file=sys.stderr)
                continue

            ext = determine_extension(cand["downloadUrl"], resp_mime, cand["mime"])
            filename = f"{slugify_query(query, c_idx)}{ext}"
            out_path = topic_dir / filename
            out_path.write_bytes(binary)

            rel_path = f"assets/{topic_id}/{filename}"
            entry = {
                "query": query,
                "file": filename,
                "path": rel_path,
                "caption": cand["caption"],
                "title": cand["title"],
                "license": cand["license"],
                "author": cand["author"],
                "width": cand["width"],
                "height": cand["height"],
                "sourceUrl": cand["sourceUrl"],
            }
            items_by_path[rel_path] = entry
            downloaded_count += 1
            print(f"[saved] {rel_path} ({len(binary) // 1024} KB) — {cand['caption'][:60]}")

    manifest = {
        "topic": topic_id,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "items": list(items_by_path.values()),
    }
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"[done] Saved {downloaded_count} image(s). Manifest: assets/{topic_id}/manifest.json")
    return downloaded_count


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Fetch topic images from Wikimedia Commons / Wikipedia with rate limiting."
    )
    parser.add_argument("--topic", required=True, help="Topic ID (subdirectory under assets/)")
    parser.add_argument("--queries", required=True, nargs="+", help="One or more image search queries")
    parser.add_argument("--limit", type=int, default=1, help="Max images per query (default: 1)")
    parser.add_argument("--width", type=int, default=1280, help="Requested thumbnail width in px (default: 1280)")
    parser.add_argument("--lang", default="en", help="Wikipedia language code fallback (default: en)")
    parser.add_argument("--delay", type=float, default=RATE_LIMIT_SECONDS, help="Delay between requests in seconds (min 1.5)")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    try:
        topic_id = sanitize_topic_id(args.topic)
    except ValueError as err:
        print(f"ERROR: {err}", file=sys.stderr)
        return 1

    count = fetch_for_topic(
        topic_id=topic_id,
        queries=args.queries,
        limit=max(1, args.limit),
        width=max(400, args.width),
        lang=args.lang,
        delay=args.delay,
    )
    return 0 if count > 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
