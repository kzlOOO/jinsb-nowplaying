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
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TWEAKS_DIR = os.path.join(ROOT, "tweaks")
PACKAGES_DIR = os.path.join(ROOT, "packages")
JSC_BIN = "/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc"
# jinsb Resident.m hard limit: scripts larger than LARGEST (0x30000 = 196,608 bytes)
# silently fall back to Bridge mode (Script.m), losing __jinsb.tools & newClass!
RESIDENT_MAX_BYTES = 0x30000

SOURCE_META = {
    "name": "HomeNowPlaying",
    "description": "Now Playing-style Home Screen dock widget tweaks for jinsb.",
}

VALID_KINDS = {"switch", "slider", "text", "choice", "note"}
INDEX_KEYS = ("id", "name", "version", "author", "description", "section", "only", "app")
REGEX_PREV_KEYWORDS = {
    "return", "case", "throw", "in", "of", "typeof", "void", "delete", "new", "else", "do"
}
REGEX_PREV_CHARS = set("=([,:;!&|?{}+-~^%*/<>")


def die(msg: str) -> None:
    sys.exit(f"build_source: {msg}")


def compact_js(src: str) -> str:
    """Safely strip JS comments and redundant indentation while preserving strings, regexes, and newlines."""
    out: list[str] = []
    n = len(src)
    i = 0
    prev_sig = ""       # last non-whitespace char outside comments
    prev_word = ""      # last identifier/keyword before whitespace

    while i < n:
        ch = src[i]
        nxt = src[i + 1] if i + 1 < n else ""

        # Single-line comment
        if ch == "/" and nxt == "/":
            i += 2
            while i < n and src[i] != "\n":
                i += 1
            continue

        # Block comment
        if ch == "/" and nxt == "*":
            i += 2
            while i + 1 < n and not (src[i] == "*" and src[i + 1] == "/"):
                i += 1
            i += 2
            out.append(" ")
            continue

        # String literals
        if ch in ("'", '"'):
            quote = ch
            out.append(ch)
            i += 1
            while i < n:
                c = src[i]
                out.append(c)
                i += 1
                if c == "\\" and i < n:
                    out.append(src[i])
                    i += 1
                elif c == quote:
                    break
            prev_sig = quote
            prev_word = ""
            continue

        # Template literals (basic support)
        if ch == "`":
            out.append(ch)
            i += 1
            while i < n:
                c = src[i]
                out.append(c)
                i += 1
                if c == "\\" and i < n:
                    out.append(src[i])
                    i += 1
                elif c == "`":
                    break
            prev_sig = "`"
            prev_word = ""
            continue

        # Regex literal vs division operator
        if ch == "/" and (prev_sig == "" or prev_sig in REGEX_PREV_CHARS or prev_word in REGEX_PREV_KEYWORDS):
            out.append(ch)
            i += 1
            in_class = False
            while i < n:
                c = src[i]
                out.append(c)
                i += 1
                if c == "\\" and i < n:
                    out.append(src[i])
                    i += 1
                elif c == "[":
                    in_class = True
                elif c == "]":
                    in_class = False
                elif c == "/" and not in_class:
                    break
                elif c == "\n":
                    break
            while i < n and src[i].isalpha():
                out.append(src[i])
                i += 1
            prev_sig = "/"
            prev_word = ""
            continue

        # Identifiers / keywords
        if ch.isalpha() or ch in ("_", "$"):
            start = i
            while i < n and (src[i].isalnum() or src[i] in ("_", "$")):
                i += 1
            word = src[start:i]
            out.append(word)
            prev_sig = word[-1]
            prev_word = word
            continue

        out.append(ch)
        if not ch.isspace():
            prev_sig = ch
            prev_word = ""
        elif ch == "\n":
            prev_sig = prev_sig if prev_sig else ""
        i += 1

    cleaned_lines = []
    for line in "".join(out).splitlines():
        s = line.strip()
        if s:
            cleaned_lines.append(s)
    return "\n".join(cleaned_lines) + "\n"


def verify_jsc_syntax(label: str, js_code: str) -> None:
    if not os.path.isfile(JSC_BIN):
        return
    with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8", delete=False) as tf:
        tf.write(js_code)
        tmp_path = tf.name
    try:
        check = subprocess.run(
            [JSC_BIN, "-e", f"new Function(readFile({json.dumps(tmp_path)}));"],
            capture_output=True,
            text=True,
        )
        if check.returncode != 0:
            err = (check.stderr or check.stdout or "syntax error").strip()
            die(f"{label}: JavaScriptCore syntax check failed: {err}")
    finally:
        try:
            os.remove(tmp_path)
        except OSError:
            pass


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
            raw_js = f.read()
        verify_jsc_syntax(f"{name}/tweak.js (raw)", raw_js)
        js = compact_js(raw_js)
        verify_jsc_syntax(f"{name}/tweak.js (compact)", js)
        js_bytes = len(js.encode("utf-8"))
        if js_bytes > RESIDENT_MAX_BYTES:
            die(
                f"{name}: compacted tweak.js ({js_bytes} bytes) exceeds jinsb Resident.m "
                f"LARGEST limit ({RESIDENT_MAX_BYTES} bytes) — would silently fall back to Bridge mode!"
            )
        print(
            f"Packed {name} v{p['version']}: raw={len(raw_js.encode('utf-8'))}B -> "
            f"compact={js_bytes}B (resident limit={RESIDENT_MAX_BYTES}B, headroom={RESIDENT_MAX_BYTES - js_bytes}B)"
        )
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
