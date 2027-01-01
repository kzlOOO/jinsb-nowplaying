#!/usr/bin/env python3
"""
Build jinsb distribution files from tweaks/<Name>/{package.json,tweak.js}:
  - source.json          : Inline single-file jinsb source (for direct raw GitHub URL)
  - repo.json            : Standard jinsb repo index (for GitHub Pages / directory URL)
  - packages/<id>-<v>.json : Package payload referenced by repo.json with sha256
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TWEAKS_DIR = os.path.join(ROOT, "tweaks")
PACKAGES_DIR = os.path.join(ROOT, "packages")

SOURCE_META = {
    "name": "HomeNowPlaying",
    "description": "Now Playing-style Home Screen dock widget tweaks for jinsb.",
}

VALID_KINDS = {"switch", "slider", "text", "choice", "note"}
INDEX_KEYS = ("id", "name", "version", "author", "description", "section", "only", "app")


def die(msg: str) -> None:
    sys.exit(f"build_source: {msg}")


def load_json(path: str) -> dict:
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        die(f"{path}: {e}")


def collect_packages() -> list[tuple[dict, str, str | None]]:
    if not os.path.isdir(TWEAKS_DIR):
        die(f"missing tweaks directory: {TWEAKS_DIR}")
    packages = []
    for name in sorted(os.listdir(TWEAKS_DIR)):
        d = os.path.join(TWEAKS_DIR, name)
        pkg_path = os.path.join(d, "package.json")
        js_path = os.path.join(d, "tweak.js")
        if not os.path.isfile(pkg_path):
            continue
        p = load_json(pkg_path)
        for k in ("id", "name", "version"):
            if not isinstance(p.get(k), str) or not p[k]:
                die(f"{name}/package.json needs non-empty string '{k}'")
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,99}", p["id"]):
            die(f"{name}: invalid id '{p['id']}'")
        if any(q["id"] == p["id"] for q, _, _ in packages):
            die(f"{name}: duplicate id '{p['id']}'")
        if p.get("only") not in (None, "duo", "bar"):
            die(f"{name}: 'only' must be 'duo' or 'bar'")
        if "app" in p and not (isinstance(p["app"], str) and re.fullmatch(r"[A-Za-z0-9.-]+", p["app"])):
            die(f"{name}: invalid 'app' bundle identifier")
        if not os.path.isfile(js_path):
            die(f"{name}: missing tweak.js")
        for r in p.get("prefs", []):
            if r.get("kind") not in VALID_KINDS:
                die(f"{name}: invalid pref kind '{r.get('kind')}'")
            if r["kind"] != "note" and not r.get("key"):
                die(f"{name}: pref missing 'key'")
        with open(js_path, "r", encoding="utf-8") as f:
            js = f.read()
        icon_path = os.path.join(d, "icon.png")
        packages.append((p, js, icon_path if os.path.isfile(icon_path) else None))
    if not packages:
        die("no tweaks found")
    return packages


def main() -> None:
    packages = collect_packages()
    os.makedirs(PACKAGES_DIR, exist_ok=True)
    # Remove stale package payloads from older versions
    for old_name in os.listdir(PACKAGES_DIR):
        if old_name.endswith(".json"):
            os.remove(os.path.join(PACKAGES_DIR, old_name))

    # 1. Build inline source.json (identical schema to jinsb default_source.json)
    inline_repo = {
        "name": SOURCE_META["name"],
        "description": SOURCE_META["description"],
        "packages": [],
    }
    for p, js, icon in packages:
        entry = {k: p[k] for k in INDEX_KEYS if k in p}
        entry["prefs"] = p.get("prefs", [])
        entry["script"] = js
        if icon:
            with open(icon, "rb") as f:
                entry["iconData"] = base64.b64encode(f.read()).decode("ascii")
        inline_repo["packages"].append(entry)

    source_json_path = os.path.join(ROOT, "source.json")
    with open(source_json_path, "w", encoding="utf-8") as f:
        json.dump(inline_repo, f, ensure_ascii=False, indent=2)
        f.write("\n")

    # 2. Build multi-file repo.json + packages/<id>-<version>.json (identical to make_source.py -o)
    multi_repo = {
        "name": SOURCE_META["name"],
        "description": SOURCE_META["description"],
        "packages": [],
    }
    for p, js, icon in packages:
        body = {k: p[k] for k in INDEX_KEYS if k in p}
        body["prefs"] = p.get("prefs", [])
        body["script"] = js
        data = (json.dumps(body, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        rel = f"packages/{p['id']}-{p['version']}.json"
        with open(os.path.join(ROOT, rel), "wb") as f:
            f.write(data)
        entry = {k: p[k] for k in INDEX_KEYS if k in p}
        entry["file"] = rel
        entry["sha256"] = hashlib.sha256(data).hexdigest()
        if icon:
            with open(icon, "rb") as f:
                entry["iconData"] = base64.b64encode(f.read()).decode("ascii")
        multi_repo["packages"].append(entry)

    repo_json_path = os.path.join(ROOT, "repo.json")
    with open(repo_json_path, "w", encoding="utf-8") as f:
        json.dump(multi_repo, f, ensure_ascii=False, indent=2)
        f.write("\n")

    print(f"Generated source.json and repo.json ({len(packages)} package(s)).")


if __name__ == "__main__":
    main()
