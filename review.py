#!/usr/bin/env python3
"""Live review player for video edits: plays HyperFrames compositions (HTML) and video files in the
browser with a timeline, no render needed. Pause anywhere, press N, write a note; notes are saved
as review-notes.md (and .json) for the editor (or an AI assistant) to work through.

Usage:
  python3 review.py [folder] [--port 4790] [--host 127.0.0.1] [--no-open]
  python3 review.py --version
  python3 review.py --doctor        check that everything Cutnote uses is installed

Two layouts, picked from the folder you give:
  studio  a folder with (or below) a video folder that has a Project/ folder: compositions are found in
          Project/, renders in Exports/, notes in <Project>/<name> Edit/edit/review-notes.{md,json}.
  folder  anything else: the folder (a file argument means its folder) is the root. Compositions
          (.html with data-composition-id) and videos (.mp4 .mov .m4v .webm) are found up to 4 levels
          down; notes go to <root>/review-notes.{md,json}, drawings to <root>/review-drawings/.
Video files can be cut in the player (segments, optional reframe/crop) and exported next to the
source as "<name> (edited).mp4"; nothing is ever overwritten.

The page reloads a version by itself when its HTML changes, keeping the playhead, so the loop is:
note -> fix -> page refreshes -> check.
"""
import argparse, base64, glob, html, json, mimetypes, os, re, shutil, subprocess, sys, tempfile, threading, time, uuid, webbrowser
from datetime import datetime
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs, unquote, quote

HERE = os.path.dirname(os.path.abspath(__file__))
# the component library: one folder per component, served at /lib/ for the library drawer. A Cutnote install ships it as
# ./library (a development checkout may keep it two folders up).
LIB = next((d for d in (os.environ.get("CUTNOTE_LIBRARY"), os.path.join(HERE, "library"),
                        os.path.normpath(os.path.join(HERE, "..", "..", "library"))) if d and os.path.isdir(d)),
           os.path.join(HERE, "library"))
VERSION = "2.13.1"
# updates: the published version.json on the main branch says what the newest version is and what changed
REPO = "Jackd0127-dev/cutnote"
UPDATE_URL = os.environ.get("CUTNOTE_UPDATE_URL", f"https://raw.githubusercontent.com/{REPO}/main/version.json")
SETTINGS = os.path.join(os.path.expanduser(os.environ.get("CUTNOTE_CONFIG", "~/.config/cutnote")), "settings.json")
CHECK_EVERY = 6 * 3600
BOOT = f"{os.getpid()}-{time.time():.3f}"   # changes whenever the server (re)starts, so open pages know to reload
MEDIA_PIECE = 1 << 20
VIDEO_EXTS = (".mp4", ".mov", ".m4v", ".webm")
STILL_EXTS = (".jpg", ".jpeg", ".png", ".webp")
PRIVATE_NAMES = ("Keys", "private")
SKIP_DIRS = {"node_modules", ".git", "snap", "s1", "s2", "s3", "qa-trial1", "qa-trial2", "qa-trial3", "Drafts"}
LOCK = threading.Lock()
MEDIA_LOCKS = {}
EXPORTS = {}   # comp id -> job status dict


def exporting():
    return any(j.get("state") == "running" for j in list(EXPORTS.values()))


# music the assistant picked for a video: audio files in <opened folder>/Music, described (optionally) by Music/music.json
MUSIC_DIR = "Music"
AUDIO_EXTS = (".mp3", ".m4a", ".wav", ".ogg", ".aac")
# a music clip's file: Music/<plain name>.<audio ext>. One level only, no hidden files; names may hold letters, digits,
# spaces and - _ ( ) & ' . ,  (no slash or backslash, so never a path out of the folder)
MUSIC_RE = re.compile(r"Music/(?!\.)[\w \-()&'.,]{1,160}\.(?i:mp3|m4a|wav|ogg|aac)")
CLIP_AT = 100000   # an added clip plays in its own stretch of source time: clip number n runs from n * CLIP_AT seconds
FOOT_INFO = {}   # (path, mtime, size) -> what ffprobe said about a footage file
MUSIC_CACHE = {}   # (path, mtime, size, what) -> duration or waveform
for _ext, _type in ((".m4a", "audio/mp4"), (".aac", "audio/aac"), (".wav", "audio/wav")):   # types every browser plays
    mimetypes.add_type(_type, _ext)


def find_video(start):
    """('studio', video folder) when a Project/ folder sits at or above start, else ('folder', root)."""
    p = os.path.abspath(start)
    root = p if os.path.isdir(p) else os.path.dirname(p)
    while p != os.path.dirname(p):   # up to the top of the drive
        if os.path.isdir(os.path.join(p, "Project")):
            return "studio", p
        p = os.path.dirname(p)
    return "folder", root


def mtime(f):
    """When a file was last changed, or None when it isn't there (any more)."""
    try:
        return os.path.getmtime(f)
    except OSError:
        return None


def find_edit(video):
    proj = os.path.join(video, "Project")
    eds = [d for d in sorted(os.listdir(proj)) if d.endswith("Edit") and os.path.isdir(os.path.join(proj, d))]
    if not eds:
        sys.exit(f"No '<name> Edit' folder in {proj}")
    return os.path.join(proj, eds[0])


def find_hf_dist(root=None):
    """The newest hyperframes install found (CLI cache, env, project, cwd, global npm) ships the player + runtime."""
    name = "hyperframes-player.global.js"
    cands = glob.glob(os.path.expanduser("~/.npm/_npx/*/node_modules/hyperframes/dist/" + name))
    if os.name == "nt":   # npm's cache lives in %LocalAppData%\npm-cache on Windows
        for base in (os.environ.get("LOCALAPPDATA"), os.environ.get("APPDATA")):
            if base:
                cands += glob.glob(os.path.join(base, "npm-cache", "_npx", "*", "node_modules", "hyperframes", "dist", name))
    cands += glob.glob("/opt/homebrew/lib/node_modules/hyperframes/dist/" + name)
    dirs = [os.environ.get("HYPERFRAMES_DIST"), root and os.path.join(root, "node_modules", "hyperframes", "dist"),
            os.path.join(os.getcwd(), "node_modules", "hyperframes", "dist")]
    npm = "npm.cmd" if os.name == "nt" else "npm"
    try:
        g = subprocess.run([npm, "root", "-g"], capture_output=True, text=True, timeout=5).stdout.strip()
        if g:
            dirs.append(os.path.join(g, "hyperframes", "dist"))
    except (OSError, subprocess.SubprocessError):
        pass
    try:   # npx keeps packages in npm's cache folder, wherever npm is configured to put it
        c = subprocess.run([npm, "config", "get", "cache"], capture_output=True, text=True, timeout=5).stdout.strip()
        if c and os.path.isdir(c):
            cands += glob.glob(os.path.join(c, "_npx", "*", "node_modules", "hyperframes", "dist", name))
    except (OSError, subprocess.SubprocessError):
        pass
    cands += [os.path.join(d, name) for d in dirs if d]
    cands = [c for c in cands if os.path.isfile(c)]
    if not cands:
        return None
    return os.path.dirname(max(cands, key=os.path.getmtime))


def clean_format(f):
    """Delivery format from the page: {aspect, w, h, x, y}; None if it isn't valid."""
    if not isinstance(f, dict):
        return None
    num = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and abs(v) != float("inf")
    asp, w, h, x, y = (f.get(k) for k in ("aspect", "w", "h", "x", "y"))
    if not isinstance(asp, str) or not all(isinstance(v, int) and not isinstance(v, bool) and 16 <= v <= 8192 for v in (w, h)):
        return None
    if not (num(x) and num(y)):
        return None
    return {"aspect": asp[:16], "w": w, "h": h, "x": min(1.0, max(0.0, float(x))), "y": min(1.0, max(0.0, float(y)))}


class State:
    def __init__(self, layout, video):
        self.layout = layout
        self.root = self.video = video
        if layout == "studio":
            self.edit = find_edit(video)
            base = os.path.join(self.edit, "edit")
            self.notes_json = os.path.join(base, "review-notes.json")
            self.notes_md = os.path.join(base, "review-notes.md")
        else:
            self.edit = base = video
            self.notes_json = os.path.join(base, "review-notes.json")
            self.notes_md = os.path.join(base, "review-notes.md")
        self.drawings = os.path.join(base, "review-drawings")
        self.cache = os.path.join(base, ".review-cache")
        self.hf = find_hf_dist(video)
        self.sig, self.dirs = None, {}   # files_sig

    # ---------- versions ----------
    def comps(self):
        out = []
        studio = self.layout == "studio"
        proj = os.path.join(self.video, "Project") if studio else self.video
        skip = SKIP_DIRS | {"review-drawings", ".review-cache"}
        for root, dirs, files in os.walk(proj):
            dirs[:] = [d for d in dirs if d not in skip and not d.startswith(".") and d.casefold() not in {n.casefold() for n in PRIVATE_NAMES}
                       and not os.path.islink(os.path.join(root, d))]
            if root.count(os.sep) - proj.count(os.sep) > 3:
                dirs[:] = []
            for f in files:
                if not studio and f.lower().endswith(VIDEO_EXTS):
                    full = os.path.join(root, f)
                    rel = os.path.relpath(full, self.video)
                    try:
                        out.append({"id": rel, "label": "Video: " + rel, "kind": "video", "mtime": os.path.getmtime(full)})
                    except OSError:
                        pass
                    continue
                if not f.endswith(".html") or "template" in f:
                    continue
                full = os.path.join(root, f)
                try:
                    with open(full, "rb") as fh:
                        head = fh.read(200000)
                    if b"data-composition-id" not in head:
                        continue
                    if head.lstrip().startswith(b"<template"):
                        continue  # a scene file mounted by another composition, not playable on its own
                    if os.path.getsize(full) < 4000 and b"data-composition-src" not in head and b"<audio" not in head and b"<video" not in head:
                        continue  # the empty starter index.html
                except OSError:
                    continue
                rel, at = os.path.relpath(full, self.video), mtime(full)
                if at is None:
                    continue   # it went while we looked
                m = re.match(r"trial-(\d+)\.html$", f)
                label = f"V{m.group(1)}" if m else os.path.relpath(full, proj)
                if f == "index.html" and root.endswith(" - Versions"):
                    label = "Last rendered version (index.html)"
                out.append({"id": rel, "label": label, "kind": "code", "mtime": at})
        exp = os.path.join(self.video, "Exports")
        for full in sorted(glob.glob(os.path.join(exp, "**", "*"), recursive=True)) if studio else []:
            if not full.lower().endswith(VIDEO_EXTS) or not os.path.isfile(full):
                continue
            rel, at = os.path.relpath(full, self.video), mtime(full)
            if at is not None:
                out.append({"id": rel, "label": "Render: " + os.path.relpath(full, exp), "kind": "video", "mtime": at})
        for v in hub_videos(self.video) if studio and not out else []:   # nothing built or exported yet: its footage plays, as it does on its card
            full = os.path.join(self.video, *v["f"].split("/"))
            at = mtime(full)
            if v["kind"] in ("Video", "Footage", "Draft") and at is not None:
                out.append({"id": os.path.relpath(full, self.video), "label": "Video: " + v["f"], "kind": "video", "mtime": at})
        out.sort(key=lambda c: (c["kind"] != "code", c["id"].replace(os.sep, "/").startswith("Footage/"), not c["label"].startswith("V"), c["label"]))   # raw clips come after the cuts
        return out + ([] if studio else self.drafts(skip - {"Drafts"}))

    def inside(self):
        """What is in a folder with nothing to play, in a few words: "references (36 images), INFO.md"."""
        out, kinds = [], ((STILL_EXTS, "image"), (AUDIO_EXTS, "sound"), (VIDEO_EXTS, "video"))
        try:
            names = sorted(n for n in os.listdir(self.video) if not n.startswith(".") and n.casefold() not in {k.casefold() for k in PRIVATE_NAMES})
        except OSError:
            return ""
        for n in names[:12]:
            full, count, seen = os.path.join(self.video, n), {}, 0
            if not os.path.isdir(full) or os.path.islink(full):
                out.append(n)
                continue
            for root, dirs, files in os.walk(full):
                dirs[:] = [d for d in dirs if not d.startswith(".") and d.casefold() not in {k.casefold() for k in PRIVATE_NAMES}]
                for f in files:
                    if not f.startswith("."):
                        kind = next((k for exts, k in kinds if f.lower().endswith(exts)), "file")
                        count[kind] = count.get(kind, 0) + 1
                        seen += 1
                if seen > 3000:
                    break
            out.append(f"{n} ({', '.join(f'{c} {k}' + ('s' if c != 1 else '') for k, c in count.items()) or 'empty'})")
        return ", ".join(out) + (f" and {len(names) - 12} more" if len(names) > 12 else "")

    def drafts(self, skip):
        """The videos in a plain folder's Drafts, after everything else so they never change what opens first. Newest first, Old ones last."""
        out, top = [], os.path.join(self.video, "Drafts")
        if os.path.islink(top):
            return out
        for root, dirs, files in os.walk(top):
            dirs[:] = [d for d in dirs if d not in skip and not d.startswith(".") and d.casefold() not in {n.casefold() for n in PRIVATE_NAMES}
                       and not os.path.islink(os.path.join(root, d))]
            if root.count(os.sep) - top.count(os.sep) > 2:
                dirs[:] = []
            for f in files:
                full = os.path.join(root, f)
                if f.startswith(".") or not f.lower().endswith(VIDEO_EXTS):
                    continue
                try:
                    mt = os.path.getmtime(full)
                except OSError:
                    continue
                out.append({"id": os.path.relpath(full, self.video), "label": "Draft: " + os.path.relpath(full, top), "kind": "video", "mtime": mt})
        old = lambda c: "old" in [x.casefold() for x in c["id"].split(os.sep)[:-1]]
        return sorted(out, key=lambda c: (old(c), -c["mtime"], c["label"]))

    def files_sig(self):
        """A number that changes when a video, picture or composition in the project is added, removed, renamed or replaced (in
        Finder, by an AI, by another tab), so an open page knows to look again. None while the folder is away. Cheap enough to ask
        every second: a folder is listed again only when its own date changed, and a slow drive is asked less often."""
        from hashlib import blake2b
        was, now = self.sig, time.time()
        if was and now - was[1] < max(0.8, was[2] * 25):
            return was[0]
        if not os.path.isdir(self.video):
            return None
        skip = {d.casefold() for d in (SKIP_DIRS - {"Drafts"}) | {"review-drawings", ".review-cache", MUSIC_DIR} | set(PRIVATE_NAMES)}
        seen, out, todo = {}, 0, [(self.video, "", 0)]
        while todo and len(seen) < 3000:
            d, rel, deep = todo.pop()
            built = self.layout == "studio" and rel.split("/")[0].casefold() == "project"   # what the build is made of: only its compositions count
            try:
                at = os.stat(d).st_mtime
                got = self.dirs.get(d)
                if not got or got[0] != at or got[1] - at < 3:   # just changed: another change could still land on the same date
                    subs, files = [], []
                    with os.scandir(d) as it:
                        for x in it:
                            n = x.name.lower()
                            if n.startswith("."):
                                continue
                            if x.is_dir(follow_symlinks=False):
                                if n not in skip:
                                    subs.append(x.name)
                            elif n.endswith(".html") or (not built and n.endswith(VIDEO_EXTS + STILL_EXTS)):
                                files.append(x.name)
                    got = (at, now, subs, files)
                seen[d] = got
            except OSError:
                continue
            for n in got[3]:
                try:
                    s_ = os.stat(os.path.join(d, n))
                except OSError:
                    continue
                mark = "" if n.lower().endswith(".html") else f"|{s_.st_mtime_ns}|{s_.st_size}"   # a rebuilt composition reloads by itself
                out = (out + int.from_bytes(blake2b(f"{rel}/{n}{mark}".encode("utf-8", "replace"), digest_size=6).digest(), "big")) % (1 << 48)   # (a number the page can hold)
            if deep < 4:
                todo += [(os.path.join(d, n), f"{rel}/{n}" if rel else n, deep + 1) for n in got[2]]
        self.dirs = seen
        self.sig = (out, now, time.time() - now)
        return out

    def opens(self, comps):
        """The version to open: the one last picked or edited, else the one the Hub's card shows and plays."""
        ids = {c["id"] for c in comps}
        rel = picked(self.video)
        if rel in ids:
            return rel
        top = next(iter(hub_videos(self.video, first=True)), None)
        f = top["f"].replace("/", os.sep) if top else None
        code = [c["id"] for c in comps if c["kind"] == "code"]
        if code:
            return next((c for c in code if f and same_cut(c, f)), None) or next((c for c in code if "/compositions/" not in c.replace(os.sep, "/")), code[0])   # (not one of the parts it's built from)
        return f if f in ids else comps[0]["id"] if comps else None

    def safe(self, rel):
        rel = (rel or "").lstrip("/")
        base = os.path.realpath(self.video)
        full = os.path.realpath(os.path.join(self.video, rel))
        ok = full == base or full.startswith(base + os.sep)
        if self.layout == "studio":
            # assets are symlinked into the Versions folder; allow what they point to inside the workspace
            ws = os.path.realpath(os.path.join(self.video, "..", "..", ".."))
            ok = ok or full.startswith(ws + os.sep)
        if not ok:
            return None
        parts = {x.casefold() for x in os.path.normpath(rel).split(os.sep) + os.path.relpath(full, base).split(os.sep)}
        if parts & {n.casefold() for n in PRIVATE_NAMES} or os.path.basename(full).casefold().startswith(".env") or os.path.basename(rel).casefold().startswith(".env"):
            return None
        return full

    # ---------- notes ----------
    def load(self):
        try:
            with open(self.notes_json) as f:
                return json.load(f)
        except (OSError, ValueError):
            return {"video": os.path.basename(self.video), "notes": []}

    def save(self, data):
        os.makedirs(os.path.dirname(self.notes_json), exist_ok=True)
        tmp = self.notes_json + ".tmp"
        with open(tmp, "w") as f:
            json.dump(data, f, indent=2)
        os.replace(tmp, self.notes_json)
        with open(self.notes_md, "w") as f:
            f.write(render_md(data, self))

    def op(self, body):
        if body.get("op") == "pick":   # a version picked from the menu: this project opens on it, and its card shows it
            pick_version(self.video, str(body.get("comp") or ""))
            return {"ok": True}
        with LOCK:
            data = self.load()
            notes = data.setdefault("notes", [])
            kind = body.get("op")
            n = body.get("note") or {}
            if kind == "add":
                n["id"] = uuid.uuid4().hex[:8]
                n["created"] = datetime.now().isoformat(timespec="seconds")
                n.setdefault("status", "open")
                self.save_drawing(n)
                notes.append(n)
            elif kind == "update":
                for x in notes:
                    if x["id"] == n.get("id"):
                        old = x.get("drawing") if isinstance(x.get("drawing"), dict) else None
                        if "drawing" in n and old and old.get("image"):
                            self.drop_drawing({"drawing": old})   # the new PNG (if any) is written below
                        x.update({k: v for k, v in n.items() if k not in ("id", "created")})
                        x["updated"] = datetime.now().isoformat(timespec="seconds")
                        if "drawing" in n:
                            dr = x.get("drawing")
                            if not (isinstance(dr, dict) and dr.get("shapes")):
                                self.drop_drawing(x)
                            else:
                                self.save_drawing(x)
            elif kind == "delete":
                gone = [x for x in notes if x["id"] == n.get("id")]
                data["notes"] = [x for x in notes if x["id"] != n.get("id")]
                for x in gone:
                    self.drop_drawing(x)
            elif kind == "edits":
                comp = body.get("comp", "")
                eds = data.setdefault("edits", {})
                e = body.get("edits")
                fmt_ = clean_format(e.get("format")) if isinstance(e, dict) else None
                frame_ = clean_frame(e.get("frame")) if isinstance(e, dict) else None
                sfx_ = clean_sfx(e.get("sfx")) if isinstance(e, dict) else []
                lanes_ = clean_lanes(e.get("lanes")) if isinstance(e, dict) else {}
                media_ = clean_media(e.get("media")) if isinstance(e, dict) else {}
                if comp and isinstance(e, dict) and (e.get("segments") or e.get("clips") or fmt_ or frame_ or sfx_ or lanes_):
                    eds[comp] = {"segments": e.get("segments"), "clips": e.get("clips") or {},
                                 "summary": [str(x) for x in (body.get("summary") or [])][:200],
                                 "label": body.get("label", comp), "updated": datetime.now().isoformat(timespec="seconds")}
                    if fmt_:
                        eds[comp]["format"] = fmt_
                    if frame_:
                        eds[comp]["frame"] = frame_
                    if sfx_:
                        eds[comp]["sfx"] = sfx_
                    if lanes_:
                        eds[comp]["lanes"] = lanes_
                    if media_:
                        eds[comp]["media"] = media_
                    if body.get("kind") in ("code", "video"):
                        eds[comp]["kind"] = body["kind"]
                    pick_version(self.video, comp)
                else:
                    eds.pop(comp, None)
                if not eds:
                    data.pop("edits", None)
            elif kind == "outspeed":   # the speed the whole video plays at in Export cut and the final render
                comp = body.get("comp", "")
                osp = data.setdefault("outSpeed", {})
                v = out_speed(body.get("speed"))
                if comp and v != 1:
                    osp[comp] = v
                else:
                    osp.pop(comp, None)
                if not osp:
                    data.pop("outSpeed", None)
            elif kind in ("approve", "unapprove"):
                comp = body.get("comp", "")
                appr = data.setdefault("approved", {})
                f = self.safe(comp)
                if kind == "approve" and f and os.path.isfile(f):
                    appr[comp] = {"sha1": sha1(f), "at": datetime.now().isoformat(timespec="seconds"),
                                  "label": body.get("label", comp)}
                    sp_ = (data.get("outSpeed") or {}).get(comp)
                    if sp_:
                        appr[comp]["speed"] = sp_
                else:
                    appr.pop(comp, None)
            stamp_rounds(data)
            self.save(data)
            return data

    def drop_drawing(self, n):
        img = (n.get("drawing") or {}).get("image") if isinstance(n.get("drawing"), dict) else None
        f = self.safe(img) if img else None
        if f and f.startswith(os.path.realpath(self.drawings) + os.sep) and os.path.isfile(f):
            os.remove(f)
        n.pop("drawing", None)

    # ---------- filmstrip + waveform for the timeline ----------
    def comp_base(self, comp):
        f = self.safe(comp)
        if not f or not os.path.isfile(f):
            return None
        d = os.path.dirname(comp)
        if os.path.basename(d) == "out" and not os.path.exists(os.path.join(os.path.dirname(f), "assets")):
            d = os.path.dirname(d)
        return d

    def media(self, comp, src):
        import hashlib
        base = self.comp_base(comp)
        k = hashlib.sha1(f"{base}|{src}".encode()).hexdigest()
        with LOCK:
            lk = MEDIA_LOCKS.setdefault(k, threading.Lock())
        with lk:   # one ffmpeg run per source at a time
            try:
                return self._media(comp, src)
            except Exception as e:  # never leave the page without an answer
                return {"error": f"media: {e.__class__.__name__}"}

    def _media(self, comp, src):
        base = self.comp_base(comp)
        if base is None or not src or "://" in src:
            return {"error": "no source"}
        rel = os.path.normpath(os.path.join(base, src))
        f = self.safe(rel)
        if not f or not os.path.isfile(f):
            return {"error": "missing"}
        return self._strip(f, rel)

    def _strip(self, f, rel):
        import hashlib, array, math
        cache = self.cache
        os.makedirs(cache, exist_ok=True)
        key = hashlib.sha1(f"{f}|{os.path.getmtime(f)}|{os.path.getsize(f)}".encode()).hexdigest()[:16]
        meta = os.path.join(cache, key + ".json")
        if os.path.isfile(meta):
            try:
                return json.load(open(meta))
            except ValueError:
                pass
        try:
            dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f],
                                       capture_output=True, text=True, timeout=30).stdout.strip() or 0)
        except (OSError, ValueError, subprocess.SubprocessError):
            dur = 0
        out = {"src": rel, "duration": dur}
        if dur > 0:
            fps = max(0.25, min(2.0, 240 / dur))
            n = int(math.ceil(dur * fps)) + 1
            jpg = os.path.join(cache, key + "-strip.jpg")
            tw, th = 54, 96
            r = subprocess.run(["ffmpeg", "-v", "error", "-y", *(["-skip_frame", "nokey"] if dur > 90 else []), "-i", f, "-vf",
                                f"fps={fps},scale={tw}:{th}:force_original_aspect_ratio=increase,crop={tw}:{th},tile={n}x1",
                                "-frames:v", "1", "-q:v", "6", jpg], capture_output=True, timeout=300)
            if r.returncode == 0 and os.path.isfile(jpg):
                out["strip"] = {"url": "/f/" + quote(os.path.relpath(jpg, self.video)), "fps": fps, "n": n, "w": tw, "h": th}
            rate = 100
            p = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"],
                               capture_output=True, timeout=300)
            if p.returncode == 0 and p.stdout:
                a = array.array("h"); a.frombytes(p.stdout[: len(p.stdout) // 2 * 2])
                step = 8000 // rate
                peaks = []
                for i in range(0, len(a), step):
                    m = max((abs(v) for v in a[i:i + step]), default=0)
                    peaks.append(int(round(100 * math.sqrt(m / 32768))))
                out["wave"] = {"rate": rate, "peaks": peaks}
        if out.get("strip") or out.get("wave"):   # only cache a result worth keeping
            with open(meta, "w") as fh:
                json.dump(out, fh)
        return out

    # ---------- footage: every video and picture in the project, to put on the timeline (footage.js) ----------
    def footage(self, limit=600):
        """The project's own videos and pictures. A studio project leaves out Project/ (what the build is made of) and Exports/."""
        skip = {d.casefold() for d in SKIP_DIRS | {"review-drawings", ".review-cache", MUSIC_DIR, "Exports"} | set(PRIVATE_NAMES) | ({"Project"} if self.layout == "studio" else set())}
        out, more = [], False
        for root, dirs, files in os.walk(self.video):
            deep = os.path.relpath(root, self.video)
            dirs[:] = [] if deep.count(os.sep) >= 4 else sorted((d for d in dirs if not d.startswith(".") and d.casefold() not in skip and not os.path.islink(os.path.join(root, d))), key=natural)
            for n in sorted(files, key=natural):
                if n.startswith(".") or not n.lower().endswith(VIDEO_EXTS + STILL_EXTS):
                    continue
                rel = os.path.normpath(os.path.join(deep, n)).replace(os.sep, "/")
                f = self.footage_file(rel)
                if not f:
                    continue
                if len(out) >= limit:
                    more = True
                    break
                try:
                    st_ = os.stat(f)
                except OSError:
                    continue   # it went while we looked
                x = {"file": rel, "name": n, "folder": "" if deep == "." else deep.replace(os.sep, "/"), "size": st_.st_size, "mtime": int(st_.st_mtime),
                     "kind": "image" if n.lower().endswith(STILL_EXTS) else "video"}
                x.update(FOOT_INFO.get((f, st_.st_mtime, st_.st_size)) or {})
                out.append(x)
            if more:
                break
        return {"clips": out, "more": more, "limit": limit}

    def footage_file(self, rel):
        """The real path of a video or picture inside the project that Cutnote may show, or None."""
        rel = str(rel or "")
        if not clip_rel(rel):
            return None
        f = self.safe(rel)
        return f if f and os.path.isfile(f) else None

    def footage_info(self, rel):
        f = self.footage_file(rel)
        return dict(probe_clip(f), file=rel) if f else None

    def footage_media(self, rel):
        """Filmstrip and waveform of a footage file, made once and cached like the main footage's."""
        f = self.footage_file(rel)
        if not f or f.lower().endswith(STILL_EXTS):
            return {"error": "no such clip"}
        with LOCK:
            lk = MEDIA_LOCKS.setdefault("foot:" + f, threading.Lock())
        with lk:
            try:
                return self._strip(f, rel)
            except Exception as e:
                return {"error": f"media: {e.__class__.__name__}"}

    # ---------- music: tracks the assistant put in <root>/Music ----------
    def music(self):
        """Every audio file in Music/ (one level), with what Music/music.json says about it. Manifest tracks come first, in
        its order (the assistant's ranking); files it doesn't mention follow by name. Only files safe() allows are listed."""
        d = os.path.join(self.root, MUSIC_DIR)
        out = {"folder": MUSIC_DIR, "path": d, "exists": os.path.isdir(d), "tracks": [], "skipped": []}
        if not out["exists"] or not self.safe(MUSIC_DIR):
            return out
        man, order = {}, []
        mf = self.safe(MUSIC_DIR + "/music.json")
        if mf and os.path.isfile(mf):
            try:
                with open(mf, encoding="utf-8") as fh:
                    j = json.load(fh)
                entries = j.get("tracks") if isinstance(j, dict) else j
            except (OSError, ValueError):
                entries, out["error"] = [], "Music/music.json isn't valid JSON, so only the file names show"
            for t in entries if isinstance(entries, list) else []:
                if isinstance(t, dict) and isinstance(t.get("file"), str) and t["file"].strip():
                    k = t["file"].replace("\\", "/").rsplit("/", 1)[-1].casefold()   # "Theories.mp3" or "Music/Theories.mp3"
                    if k not in man:
                        man[k] = t; order.append(k)
        try:
            names = [n for n in os.listdir(d) if not n.startswith(".") and n.lower().endswith(AUDIO_EXTS)]
        except OSError:
            names = []
        rank = {k: i for i, k in enumerate(order)}
        names.sort(key=lambda n: (rank.get(n.casefold(), len(rank)), n.casefold()))
        txt = lambda v, n: v.strip()[:n] if isinstance(v, str) else ""
        for n in names[:200]:
            rel = MUSIC_DIR + "/" + n
            f = self.safe(rel)
            if not f or not os.path.isfile(f):
                continue
            if not MUSIC_RE.fullmatch(rel):
                out["skipped"].append(n[:120])
                continue
            m = man.get(n.casefold()) or {}
            bpm = m.get("bpm")
            bpm = round(float(bpm), 1) if isinstance(bpm, (int, float)) and not isinstance(bpm, bool) and 20 <= bpm <= 400 else None
            mood = m.get("mood")
            mood = [mood] if isinstance(mood, str) else mood if isinstance(mood, list) else []
            st_ = os.stat(f)
            out["tracks"].append({
                "file": rel, "url": "/f/" + quote(rel), "name": n,
                "title": txt(m.get("title"), 120) or os.path.splitext(n)[0], "artist": txt(m.get("artist"), 120),
                "bpm": bpm, "mood": [txt(x, 30) for x in mood if txt(x, 30)][:8], "source": txt(m.get("source"), 60),
                "sourceId": txt(m.get("sourceId"), 80), "why": txt(m.get("why"), 300),
                "dur": round(music_probe(f, "dur"), 3), "mtime": int(st_.st_mtime), "size": st_.st_size, "listed": bool(m)})
        return out

    def music_wave(self, rel):
        """The waveform of one music file: {rate, peaks 0-100} for the timeline and the Music tab. None if it isn't one."""
        rel = (rel or "").lstrip("/")
        if not MUSIC_RE.fullmatch(rel):
            return None
        f = self.safe(rel)
        if not f or not os.path.isfile(f):
            return None
        return music_probe(f, "wave")

    # ---------- frame grabs ----------
    def save_frame(self, body):
        """Save one frame of a video file in the opened folder as a PNG in Frames/ (full resolution, never overwrites).
        body: {src: path inside the folder, t: seconds into that file, name: optional plain name}"""
        src = str(body.get("src") or "")
        f = self.safe(src) if src else None
        if not f or not os.path.isfile(f) or not f.lower().endswith(VIDEO_EXTS):
            return 404, {"error": "That clip isn't a video file in this folder"}
        try:
            t = max(0.0, float(body.get("t") or 0))
        except (TypeError, ValueError):
            return 400, {"error": "bad time"}
        base = re.sub(r"[^A-Za-z0-9 _()&',.-]+", " ", str(body.get("name") or os.path.splitext(os.path.basename(f))[0])).strip()[:80] or "Frame"
        m, sec = int(t // 60), t - int(t // 60) * 60
        stamp = f"{m}m{sec:05.2f}s"
        out_dir = os.path.join(self.root, "Frames")
        os.makedirs(out_dir, exist_ok=True)
        out, n = None, 1
        while out is None:
            cand = os.path.join(out_dir, f"{base} - frame {stamp}{'' if n == 1 else f' ({n})'}.png")
            try:
                os.close(os.open(cand, os.O_CREAT | os.O_EXCL | os.O_WRONLY))
                out = cand
            except FileExistsError:
                n += 1
        r = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-y", "-ss", f"{t:.4f}", "-i", f, "-frames:v", "1", out], capture_output=True, text=True, timeout=60)
        if r.returncode != 0 or not os.path.getsize(out):
            try:
                os.remove(out)
            except OSError:
                pass
            return 500, {"error": "ffmpeg couldn't grab that frame"}
        return 200, {"out": os.path.relpath(out, self.root)}

    # ---------- video export ----------
    def export_status(self, comp):
        j = EXPORTS.get(comp)
        if not j:
            return {"state": "idle", "progress": 0}
        return {k: j[k] for k in ("state", "progress", "out", "error") if k in j}

    def export_start(self, comp):
        """(http code, status dict). One ffmpeg job per comp at a time."""
        f = self.safe(comp) if comp else None
        if not f or not os.path.isfile(f) or not f.lower().endswith(VIDEO_EXTS):
            return 404, {"error": "not a video file"}
        if self.layout != "folder":
            return 403, {"error": "export is only for plain video folders; studio renders come from the render script"}
        if comp not in {c["id"] for c in self.comps() if c["kind"] == "video"}:
            return 404, {"error": "not a video in this folder"}
        with LOCK:
            if UPD.state in ("updating", "restarting"):
                return 409, {"error": "Cutnote is updating: export again in a moment"}
            j = EXPORTS.get(comp)
            if j and j["state"] == "running":
                return 200, self.export_status(comp)
            try:
                with open(self.notes_json) as fh:
                    nd_ = json.load(fh)
                e = (nd_.get("edits") or {}).get(comp)
                osp = out_speed((nd_.get("outSpeed") or {}).get(comp))
            except (OSError, ValueError):
                e, osp = None, 1
            if not isinstance(e, dict):
                if osp == 1:
                    return 400, {"error": "no edits stored for this video"}
                e = {}   # nothing cut: the whole video, at the chosen speed
            EXPORTS[comp] = job = {"state": "running", "progress": 0}
        threading.Thread(target=self._export, args=(job, f, e, osp), daemon=True).start()
        return 200, self.export_status(comp)

    def _export(self, job, f, e, osp=1):
        out = None
        try:
            def probe(*args):
                return subprocess.run(["ffprobe", "-v", "error", *args, f], capture_output=True, text=True, timeout=60).stdout
            info = json.loads(probe("-select_streams", "v:0", "-show_entries", "stream=width,height,avg_frame_rate,color_transfer,color_primaries,color_space:stream_tags=rotate:stream_side_data=rotation:format=duration", "-of", "json"))
            st0 = info["streams"][0]
            sw, sh = st0["width"], st0["height"]
            rot = (st0.get("tags") or {}).get("rotate") or next((d.get("rotation") for d in st0.get("side_data_list") or [] if "rotation" in d), 0)
            try:
                if abs(int(float(rot))) % 180 == 90:   # ffmpeg autorotates before the filters: crop in display orientation
                    sw, sh = sh, sw
            except (TypeError, ValueError):
                pass
            dur = float(info["format"]["duration"])
            has_audio = bool(probe("-select_streams", "a", "-show_entries", "stream=codec_type", "-of", "csv=p=0").strip())
            media = clean_media(e.get("media"))   # clips cut in from other files: a span from n * CLIP_AT up plays clip n

            def clip_file(rel, name):
                fc = self.footage_file(rel)
                if not fc:
                    raise ValueError(f"{name} isn't in this project any more: put it back or take it off the timeline")
                return fc

            def clip_of(t):
                m = media.get(str(int(t // CLIP_AT)))
                if not m:
                    raise ValueError("a clip on the timeline has lost its file: delete it and add it again")
                return m
            segs = []
            for s_ in (e.get("segments") or [{"in": 0, "out": dur}]):
                try:
                    a, b = float(s_["in"]), float(s_["out"])
                    base = a // CLIP_AT * CLIP_AT if a >= CLIP_AT else 0.0
                    if base:
                        m = clip_of(a)
                        a, b = max(base, a), min(base + (36000.0 if m.get("img") else m["dur"]), b)
                    else:
                        a, b = max(0.0, a), min(dur, b)
                except (KeyError, TypeError):
                    continue
                if b - a > 0.01:
                    segs.append((a, b, seg_speed(s_), s_ if isinstance(s_, dict) else {}))
            if not segs:
                raise ValueError("no valid segments")
            total = sum((b - a) / sp for a, b, sp, _ in segs)
            lanes = e.get("lanes") or {}
            clip_sw = lanes.get("clips") or {}

            def sw_muted(x):   # per-sound switch, or an older save's row switch (music sits on its own track)
                kind = "ext" if x.get("kind") == "ext" else "music" if x.get("kind") == "music" else "sfx"
                return bool((clip_sw.get(f"sfx:{x.get('u')}") or {}).get("mute") or (lanes.get(f"{kind}:{x.get('row', 0)}") or {}).get("mute"))
            tops = sorted((x for x in clean_sfx(e.get("sfx")) if x.get("kind") == "clip" and not (clip_sw.get(f"sfx:{x['u']}") or {}).get("hide")), key=lambda x: -x["row"])   # the top row goes on last
            sfx = [x for x in (e.get("sfx") or []) if isinstance(x, dict) and x.get("kind") not in ("clip", "blur") and not sw_muted(x)]

            def src_file(x):   # the path ffmpeg reads: sound effects from the library, music from the opened folder
                if x.get("kind") == "ext":
                    return ""
                if x.get("kind") == "music":
                    fm = self.safe(x["file"]) if MUSIC_RE.fullmatch(str(x.get("file") or "")) else None
                    return fm if fm and os.path.isfile(fm) else None
                fl = os.path.join(LIB, x["file"])
                return fl if os.path.isfile(fl) else None
            sfx = [x for x in sfx if not x.get("mute") and src_file(x) is not None]
            sfx = [x for x in sfx if not (x.get("kind") == "ext" and not (clip_of(float(x.get("off", 0))).get("audio") if float(x.get("off", 0) or 0) >= CLIP_AT else has_audio))]
            mute_main = bool((lanes.get("wave") or {}).get("mute") or (lanes.get("prog") or {}).get("mute"))
            parts = []
            try:
                n_, d_ = (st0.get("avg_frame_rate") or "30/1").split("/")
                fps_ = max(1.0, min(240.0, float(n_) / float(d_ or 1)))
            except (ValueError, ZeroDivisionError):
                fps_ = 30.0

            def num(v, lo, hi, dflt):
                try:
                    return min(hi, max(lo, float(v)))
                except (TypeError, ValueError):
                    return dflt
            more = any(a >= CLIP_AT for a, *_ in segs)   # pieces from other files: every piece is brought to one size, rate and sound format
            snd = has_audio or any(a >= CLIP_AT and clip_of(a).get("audio") for a, *_ in segs)
            W2, H2 = sw // 2 * 2, sh // 2 * 2
            nin, in_args = 1, []   # ffmpeg's inputs after the video itself

            def add_input(fc, at, length, img=False):
                """One more input reading `length` seconds of a file from `at`, so a long clip isn't decoded from its start."""
                nonlocal nin
                in_args.append(["-loop", "1", "-framerate", f"{fps_:.3f}", "-t", f"{length:.4f}", "-i", fc] if img else ["-ss", f"{at:.4f}", "-t", f"{length:.4f}", "-i", fc])
                nin += 1
                return nin - 1

            def to_main(fc):
                """scale options that bring an HDR clip into an SDR video's colours (an iPhone clip in a normal edit), or the other way round."""
                c_ = probe_colour(fc)
                if (c_[0] in HDR_CURVES) == (st0.get("color_transfer") in HDR_CURVES) or not scale_converts():
                    return ""
                if c_[0] in HDR_CURVES:
                    return ":out_transfer=bt709:out_primaries=bt709:out_color_matrix=bt709:intent=perceptual"
                return f":out_transfer={st0['color_transfer']}:out_primaries=bt2020:out_color_matrix=bt2020nc"
            many, E_ = len(segs) > 1 or more, 0.0
            for i, (a, b, sp, fx) in enumerate(segs):
                L = (b - a) / sp   # how long this piece plays
                # Whole frames per piece, counted from the start of the edit. Rounding each piece up on its own made a
                # video with a lot of cuts run long, and the music and overlays slid out of time with the picture.
                N_ = max(1, round((E_ + L) * fps_) - round(E_ * fps_))
                T_, E_ = N_ / fps_, E_ + L
                b2 = max(b, a + T_ * sp) if many and not fx.get("rev") else b
                m, pic, aud = None, "[0:v]", "[0:a]" if has_audio else None
                if a >= CLIP_AT:
                    m = clip_of(a)
                    fc = clip_file(m["file"], m["name"])
                    k_ = add_input(fc, a % CLIP_AT, b2 - a, bool(m.get("img")))
                    pic, aud = f"[{k_}:v]", f"[{k_}:a]" if m.get("audio") and not m.get("img") else None
                fi = num(fx.get("fadeIn"), 0.0, L / 2, 0.0) if fx.get("fadeIn") else 0.0
                fo = num(fx.get("fadeOut"), 0.0, L / 2, 0.0) if fx.get("fadeOut") else 0.0
                if m:   # all of it showing, black round it where its shape differs
                    vf = f"{pic}setpts=PTS-STARTPTS,scale={W2}:{H2}:force_original_aspect_ratio=decrease:force_divisible_by=2:out_range=tv{to_main(fc)},pad={W2}:{H2}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps={fps_:.3f},format=yuv420p"
                else:
                    vf = f"[0:v]trim=start={a:.6f}:end={b2:.6f},setpts=PTS-STARTPTS" + (f",scale={W2}:{H2}:out_range=tv,setsar=1,fps={fps_:.3f},format=yuv420p" if more else "")
                if fx.get("rev"):
                    vf += ",reverse"
                if fx.get("flipH"):
                    vf += ",hflip"
                if fx.get("flipV"):
                    vf += ",vflip"
                c = fx.get("crop") if isinstance(fx.get("crop"), dict) else None
                if c:   # cropped edges go black; the frame keeps its size
                    g = lambda k: min(0.45, max(0.0, float(c.get(k, 0) or 0)))
                    l, r, t, bo = g("l"), g("r"), g("t"), g("b")
                    for box in ([f"0:0:iw*{l}:ih"] if l else []) + ([f"iw*(1-{r}):0:iw*{r}:ih"] if r else []) + ([f"0:0:iw:ih*{t}"] if t else []) + ([f"0:ih*(1-{bo}):iw:ih*{bo}"] if bo else []):
                        x_, y_, w_, h_ = box.split(":")
                        vf += f",drawbox=x={x_}:y={y_}:w={w_}:h={h_}:color=black:t=fill"
                if abs(sp - 1) > 1e-3:
                    vf += f",setpts=PTS/{sp:.6f}" + (f",fps={fps_:.3f}" if many else ",fps=30" if sp < 1 else "")
                tf = fx.get("tf") if isinstance(fx.get("tf"), dict) else None
                if tf:   # the piece's own scale and position on the frame; black where it no longer covers
                    sc = num(tf.get("s"), 0.1, 8.0, 1.0)
                    parts.append(vf + f",scale=trunc(iw*{sc}/2)*2:trunc(ih*{sc}/2)*2[t{i}]")
                    parts.append(f"color=c=black:s={W2 if more else sw}x{H2 if more else sh}:r={fps_:.3f}:d={L:.4f}[bg{i}]")
                    vf = f"[bg{i}][t{i}]overlay=x=(W-w)/2+{num(tf.get('dx'), -1e5, 1e5, 0):.1f}:y=(H-h)/2+{num(tf.get('dy'), -1e5, 1e5, 0):.1f}:shortest=1,setsar=1"
                if fx.get("op") is not None:   # opacity over black
                    op = num(fx.get("op"), 0.0, 1.0, 1.0)
                    vf += f",lutyuv=y='16+(val-16)*{op:.3f}':u='128+(val-128)*{op:.3f}':v='128+(val-128)*{op:.3f}'"
                if fi:
                    vf += f",fade=t=in:st=0:d={fi:.3f}"
                if fo:
                    vf += f",fade=t=out:st={max(0.0, L - fo):.3f}:d={fo:.3f}"
                if more:
                    vf += f",fps={fps_:.3f},format=yuv420p,setsar=1"
                if many:
                    vf += f",tpad=stop_mode=clone:stop_duration=0.5,trim=duration={T_ - 0.5 / fps_:.6f}"
                parts.append(vf + f"[v{i}]")
                if snd and not aud:
                    parts.append(f"anullsrc=r=48000:cl=stereo,atrim=duration={T_ if many else L:.6f},asetpts=PTS-STARTPTS[a{i}]")
                elif snd:
                    af = f"{aud}asetpts=PTS-STARTPTS" if m else f"[0:a]atrim=start={a:.6f}:end={b2:.6f},asetpts=PTS-STARTPTS"
                    if fx.get("rev"):
                        af += ",areverse"
                    if abs(sp - 1) > 1e-3:
                        af += "," + atempo_chain(sp)
                    if fx.get("mute"):   # its audio was taken out onto the Audio track
                        af += ",volume=0"
                    elif fx.get("vol") is not None:
                        af += f",volume={num(fx.get('vol'), 0.0, 2.0, 1.0):.3f}"
                    if fi:
                        af += f",afade=t=in:st=0:d={fi:.3f}"
                    if fo:
                        af += f",afade=t=out:st={max(0.0, L - fo):.3f}:d={fo:.3f}"
                    if more:
                        af += ",aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo"
                    if many:
                        af += f",apad,atrim=duration={T_:.6f}"
                    parts.append(af + f"[a{i}]")
            ins = "".join(f"[v{i}]" + (f"[a{i}]" if snd else "") for i in range(len(segs)))
            parts.append(f"{ins}concat=n={len(segs)}:v=1:a={1 if snd else 0}[vc]" + ("[ac]" if snd else ""))
            # source time -> program time (for sound effects placed in source time)
            def to_prog(t):
                E, best = 0.0, None
                for a, b, sp, _ in segs:
                    if a - 1e-6 <= t < b - 1e-6:
                        return E + (t - a) / sp
                    if a >= t and a // CLIP_AT == t // CLIP_AT and (best is None or a < best[0]):
                        best = (a, E)
                    E += (b - a) / sp
                return best[1] if best else None
            mix = []
            if snd:
                parts.append("[ac]volume=0[am]" if mute_main else "[ac]anull[am]")
                mix.append("[am]")
            inputs = {}
            for k, x in enumerate(sfx):
                at = to_prog(float(x["start"]))
                if at is None or at >= total:
                    continue
                d = min(float(x["dur"]), total - at)
                xsp = min(16.0, max(0.1, float(x.get("sp") or 1))) if x.get("kind") == "ext" else 1.0
                off = float(x.get("off", 0) or 0)
                if x.get("kind") == "ext" and off >= CLIP_AT:   # the sound taken out of an added clip
                    m = clip_of(off)
                    src, off = f"{add_input(clip_file(m['file'], m['name']), off % CLIP_AT, d * xsp)}:a", 0.0
                elif x.get("kind") == "ext":
                    src = "0:a"
                else:
                    if x["file"] not in inputs:
                        in_args.append(["-i", src_file(x)])
                        inputs[x["file"]] = nin; nin += 1
                    src = f"{inputs[x['file']]}:a"
                ch = f"[{src}]atrim=start={off:.4f}:duration={d * xsp:.4f},asetpts=PTS-STARTPTS"
                if x.get("kind") == "ext" and x.get("rev"):
                    ch += ",areverse"
                if abs(xsp - 1) > 1e-3:
                    ch += "," + atempo_chain(xsp)
                ch += f",volume={float(x.get('vol', 1)):.3f}"
                if x.get("denoise"):
                    ch += ",afftdn=nf=-25"
                if x.get("voice"):
                    ch += ",highpass=f=80,equalizer=f=3000:t=q:w=1.2:g=4"
                if x.get("norm"):
                    ch += ",loudnorm=I=-14:TP=-1.5:LRA=11"
                if x.get("fadeIn"):
                    ch += f",afade=t=in:d={min(float(x['fadeIn']), d / 2):.3f}"
                if x.get("fadeOut"):
                    fo = min(float(x["fadeOut"]), d / 2)
                    ch += f",afade=t=out:st={max(0.0, d - fo):.3f}:d={fo:.3f}"
                parts.append(ch + f",aresample=48000,aformat=channel_layouts=stereo,adelay={int(at * 1000)}:all=1[s{k}]")
                mix.append(f"[s{k}]")
            over = []   # clips playing on top: (filter chain, x, y, from, to)
            for k, x in enumerate(tops):
                at = to_prog(x["start"])
                if at is None or at >= total:
                    continue
                xsp, d, img = x.get("sp", 1.0), min(x["dur"], total - at), bool(x.get("img"))
                fc = clip_file(x["file"], x["name"])
                k_ = add_input(fc, x["off"], d * xsp, img)
                fi, fo = min(x.get("fadeIn", 0), d / 2), min(x.get("fadeOut", 0), d / 2)
                bw, bh = max(2, round(x["w"] * W2 / 2) * 2), max(2, round(x["h"] * H2 / 2) * 2)
                ox, oy = round(x["x"] * W2), round(x["y"] * H2)
                ch = f"[{k_}:v]setpts=(PTS-STARTPTS)/{xsp:.6f},scale={bw}:{bh}:force_original_aspect_ratio=increase:out_range=tv{to_main(fc)},crop={bw}:{bh},setsar=1,fps={fps_:.3f}"
                ch += (",hflip" if x.get("flipH") else "") + (",vflip" if x.get("flipV") else "")
                c = x.get("crop")
                if c:
                    cw_, ch_ = max(2, int(bw * (1 - c["l"] - c["r"])) // 2 * 2), max(2, int(bh * (1 - c["t"] - c["b"])) // 2 * 2)
                    ch += f",crop={cw_}:{ch_}:{int(bw * c['l'])}:{int(bh * c['t'])}"
                    ox, oy = ox + int(bw * c["l"]), oy + int(bh * c["t"])
                ch += ",format=yuva420p"
                if x.get("op") is not None:
                    ch += f",colorchannelmixer=aa={x['op']:.3f}"
                if fi:
                    ch += f",fade=t=in:st=0:d={fi:.3f}:alpha=1"
                if fo:
                    ch += f",fade=t=out:st={max(0.0, d - fo):.3f}:d={fo:.3f}:alpha=1"
                over.append((ch + f",setpts=PTS+{at:.4f}/TB", ox, oy, at, at + d))
                if x.get("audio") and not img and not x.get("mute") and x["vol"] > 0 and not (clip_sw.get(f"sfx:{x['u']}") or {}).get("mute"):
                    af = f"[{k_}:a]asetpts=PTS-STARTPTS" + ("," + atempo_chain(xsp) if abs(xsp - 1) > 1e-3 else "") + f",volume={x['vol']:.3f}"
                    if fi:
                        af += f",afade=t=in:d={fi:.3f}"
                    if fo:
                        af += f",afade=t=out:st={max(0.0, d - fo):.3f}:d={fo:.3f}"
                    parts.append(af + f",aresample=48000,aformat=channel_layouts=stereo,adelay={int(at * 1000)}:all=1[o{k}]")
                    mix.append(f"[o{k}]")
            has_out_audio = bool(mix)
            if not snd and mix:
                parts.append(f"anullsrc=r=48000:cl=stereo,atrim=duration={total:.4f}[sil]")
                mix.insert(0, "[sil]")
            if has_out_audio:
                parts.append(f"{''.join(mix)}amix=inputs={len(mix)}:duration=first:normalize=0[ao]" if len(mix) > 1 else f"{mix[0]}anull[ao]")
            mv = (clean_frame(e.get("frame")) or {}).get("@main") or {}
            if mv.get("dx") or mv.get("dy") or (mv.get("s") or 1) != 1:   # the footage moved or resized on its frame
                sc = min(8.0, max(0.1, float(mv.get("s") or 1)))
                try:
                    n_, d_ = (st0.get("avg_frame_rate") or "30/1").split("/")
                    fps_ = max(1.0, min(240.0, float(n_) / float(d_ or 1)))
                except (ValueError, ZeroDivisionError):
                    fps_ = 30.0
                parts.append(f"color=c=black:s={W2 if more else sw}x{H2 if more else sh}:r={fps_:.3f}:d={total:.4f}[bgm]")
                parts.append(f"[vc]scale=trunc(iw*{sc}/2)*2:trunc(ih*{sc}/2)*2[vsc]")
                parts.append(f"[bgm][vsc]overlay=x=(W-w)/2+{float(mv.get('dx') or 0):.1f}:y=(H-h)/2+{float(mv.get('dy') or 0):.1f}:shortest=1,setsar=1[vmv]")
                vin = "[vmv]"
            else:
                vin = "[vc]"
            if (lanes.get("prog") or {}).get("hide"):   # footage switched off: keep the timing, show black
                parts.append(f"{vin}drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill[vhid]")
                vin = "[vhid]"
            for k, (ch, ox, oy, t0, t1) in enumerate(over):
                parts.append(ch + f"[ov{k}]")
                parts.append(f"{vin}[ov{k}]overlay=x={ox}:y={oy}:eof_action=repeat:enable='gte(t,{t0:.4f})*lt(t,{t1:.4f})'[on{k}]")
                vin = f"[on{k}]"
            fm = clean_format(e.get("format"))
            if fm:
                r = fm["w"] / fm["h"]
                cw, ch = (sh * r, sh) if sw / sh > r else (sw, sw / r)
                cw, ch = min(sw, int(cw) // 2 * 2), min(sh, int(ch) // 2 * 2)
                cx = int(min(max(fm["x"] * sw - cw / 2, 0), sw - cw)) // 2 * 2
                cy = int(min(max(fm["y"] * sh - ch / 2, 0), sh - ch)) // 2 * 2
                parts.append(f"{vin}crop={cw}:{ch}:{cx}:{cy},scale={fm['w'] // 2 * 2}:{fm['h'] // 2 * 2},setsar=1[vo]")
            else:
                parts.append(f"{vin}scale=trunc(iw/2)*2:trunc(ih/2)*2[vo]")
            # blurs drawn over private things (Blur track): x/y/w/h are fractions of the frame as shown
            ow, oh = (fm["w"] // 2 * 2, fm["h"] // 2 * 2) if fm else (sw // 2 * 2, sh // 2 * 2)
            blurs = []
            for x in e.get("sfx") or []:
                if not isinstance(x, dict) or x.get("kind") != "blur":
                    continue
                if (clip_sw.get(f"sfx:{x.get('u')}") or {}).get("hide") or (lanes.get(f"blur:{x.get('row', 0)}") or {}).get("hide"):
                    continue
                at = to_prog(float(x.get("start", 0)))
                if at is None or at >= total:
                    continue
                bx, by = int(num(x.get("x"), 0, 1, 0) * ow), int(num(x.get("y"), 0, 1, 0) * oh)
                bw, bh = int(num(x.get("w"), 0, 1, 0) * ow) // 2 * 2, int(num(x.get("h"), 0, 1, 0) * oh) // 2 * 2
                bw, bh = min(bw, ow - bx) // 2 * 2, min(bh, oh - by) // 2 * 2
                if bw >= 4 and bh >= 4:
                    blurs.append((at, min(total, at + float(x.get("dur", 0))), bx, by, bw, bh, x.get("shape") == "circle", num(x.get("amt"), 0.3, 2.5, 1.0)))
            if blurs:
                parts[-1] = parts[-1][:-len("[vo]")] + "[vb0]"
                for k, (t0, t1, bx, by, bw, bh, rnd, amt) in enumerate(blurs):
                    sig = max(2.0, 24 * amt * ow / 1080)   # the same strength the player shows
                    chn = f"[bs{k}]crop={bw}:{bh}:{bx}:{by},gblur=sigma={sig:.1f}:steps=3"
                    if rnd:   # round: keep only the ellipse inside the box
                        chn += ",format=yuva444p,geq=lum='p(X,Y)':cb='cb(X,Y)':cr='cr(X,Y)':a='if(lte(pow((X-W/2)/(W/2),2)+pow((Y-H/2)/(H/2),2),1),255,0)'"
                    parts.append(f"[vb{k}]split[vm{k}][bs{k}]")
                    parts.append(chn + f"[bl{k}]")
                    parts.append(f"[vm{k}][bl{k}]overlay=x={bx}:y={by}:enable='between(t,{t0:.3f},{t1:.3f})'" + ("[vo]" if k == len(blurs) - 1 else f"[vb{k + 1}]"))
            if osp != 1:   # the whole video at the chosen speed: picture retimed (frames dropped or held at the source rate), sound pitch-kept
                parts[-1] = parts[-1][:-len("[vo]")] + "[vsp]"
                parts.append(f"[vsp]setpts=PTS/{osp:.6f},fps={fps_:.3f}[vo]")
                if has_out_audio:
                    parts.append(f"[ao]{atempo_chain(osp)}[aosp]")
                total /= osp
            stem, n = os.path.splitext(f)[0], 1
            while out is None:   # reserve a fresh name; never overwrite
                tag = "edited" if osp == 1 else f"{osp:g}x"
                cand = f"{stem} ({tag}{'' if n == 1 else ' ' + str(n)}).mp4"
                try:
                    os.close(os.open(cand, os.O_CREAT | os.O_EXCL | os.O_WRONLY))
                    out = cand
                except FileExistsError:
                    n += 1
            cmd = ["ffmpeg", "-v", "error", "-nostdin", "-y", "-i", f]
            for a_ in in_args:
                cmd += a_
            cmd += ["-filter_complex", ";".join(parts), "-map", "[vo]"]
            cmd += ["-map", "[aosp]" if osp != 1 else "[ao]"] if has_out_audio else ["-an"]
            cmd += ["-c:v", "libx264", "-crf", "18", "-preset", "medium", "-pix_fmt", "yuv420p"]
            cmd += ["-c:a", "aac", "-b:a", "192k"] if has_out_audio else []
            cmd += ["-movflags", "+faststart", "-progress", "pipe:1", out]
            with tempfile.TemporaryFile() as err:
                p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=err, text=True)
                for line in p.stdout:
                    if line.startswith("out_time_us="):
                        try:
                            job["progress"] = max(0.0, min(0.99, int(line.split("=")[1]) / 1e6 / total))
                        except ValueError:
                            pass
                p.wait()
                if p.returncode != 0:
                    err.seek(0)
                    tail = err.read().decode(errors="replace").strip().splitlines()
                    raise RuntimeError(tail[-1][:200] if tail else f"ffmpeg exit {p.returncode}")
            job.update(state="done", progress=1, out=os.path.relpath(out, self.video))
        except Exception as ex:
            if out and os.path.isfile(out):
                try:
                    os.remove(out)
                except OSError:
                    pass
            job.update(state="error", error=(str(ex) or ex.__class__.__name__)[:200])

    def save_drawing(self, n):
        """The page sends the drawing as a PNG data URL; keep it as a file next to the notes, not inside the JSON."""
        dr = n.get("drawing")
        if not isinstance(dr, dict):
            n.pop("drawing", None)
            return
        png = dr.pop("png", None)
        prefix = "data:image/png;base64,"
        if isinstance(png, str) and png.startswith(prefix):
            try:
                raw = base64.b64decode(png[len(prefix):], validate=True)
            except ValueError:
                raw = b""
            if raw.startswith(b"\x89PNG"):
                os.makedirs(self.drawings, exist_ok=True)
                f = os.path.join(self.drawings, f"{n['id']}.png")
                with open(f, "wb") as fh:
                    fh.write(raw)
                dr["image"] = os.path.relpath(f, self.video)


def natural(n):
    """clip2 before clip10"""
    return [(0, int(x), "") if x.isdecimal() else (1, 0, x) for x in re.split(r"(\d+)", n.casefold())]


def photo_turned(f):
    """True for a phone photo stored on its side: the turn is in the picture itself, not the stream."""
    try:
        r = subprocess.run(["ffprobe", "-v", "error", "-read_intervals", "%+#1", "-show_entries", "frame_side_data=rotation", "-of", "json", f],
                           capture_output=True, text=True, timeout=20).stdout
        return any(abs(float(x.get("rotation") or 0)) % 180 == 90 for fr in json.loads(r or "{}").get("frames") or [] for x in fr.get("side_data_list") or [])
    except (OSError, ValueError, subprocess.SubprocessError):
        return False


def probe_clip(f):
    """Length, size as shown, sound and codec of a video or picture, kept until the file changes."""
    s_ = os.stat(f)
    key = (f, s_.st_mtime, s_.st_size)
    if key in FOOT_INFO:
        return FOOT_INFO[key]
    still = f.lower().endswith(STILL_EXTS)
    try:
        j = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_entries",
                                       "stream=codec_type,codec_name,width,height,avg_frame_rate:stream_tags=rotate:stream_side_data=rotation:stream_disposition=attached_pic:format=duration",
                                       "-of", "json", f], capture_output=True, text=True, timeout=40).stdout or "{}")
    except (OSError, ValueError, subprocess.SubprocessError):
        return {"dur": 0, "w": 0, "h": 0, "audio": False, "bad": True}
    sts = j.get("streams") or []
    v = next((x for x in sts if x.get("codec_type") == "video" and not (x.get("disposition") or {}).get("attached_pic")), None) or {}
    w, h = int(v.get("width") or 0), int(v.get("height") or 0)
    if turned(v) or (still and photo_turned(f)):
        w, h = h, w
    try:
        dur = 0 if still else float((j.get("format") or {}).get("duration") or 0)
    except ValueError:
        dur = 0
    out = {"dur": round(dur, 3), "w": w, "h": h, "audio": any(x.get("codec_type") == "audio" for x in sts), "codec": str(v.get("codec_name") or "")}
    if not w or (not still and dur <= 0):
        out["bad"] = True
        return out   # a file still being copied is looked at again next time
    if len(FOOT_INFO) > 5000:
        FOOT_INFO.clear()
    FOOT_INFO[key] = out
    return out


HDR_CURVES = ("smpte2084", "arib-std-b67")


def probe_colour(f):
    """(transfer, primaries) of a video, "" when it doesn't say."""
    try:
        v = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_transfer,color_primaries", "-of", "json", f],
                                      capture_output=True, text=True, timeout=40).stdout or "{}")["streams"][0]
    except (OSError, ValueError, KeyError, IndexError, subprocess.SubprocessError):
        v = {}
    return str(v.get("color_transfer") or ""), str(v.get("color_primaries") or "")


SCALE_CONVERTS = None


def scale_converts():
    """Can this ffmpeg's scale filter turn HDR into SDR? Older ones can't (the clip then keeps its own flatter colours, rather than stopping the export)."""
    global SCALE_CONVERTS
    if SCALE_CONVERTS is None:
        try:
            SCALE_CONVERTS = "out_transfer" in subprocess.run(["ffmpeg", "-hide_banner", "-h", "filter=scale"], capture_output=True, text=True, timeout=20).stdout
        except (OSError, subprocess.SubprocessError):
            SCALE_CONVERTS = False
    return SCALE_CONVERTS


def turned(st0):
    """Does this video stream play on its side (a phone's rotation tag)? ffmpeg turns it upright before any filter."""
    rot = (st0.get("tags") or {}).get("rotate") or next((d.get("rotation") for d in st0.get("side_data_list") or [] if "rotation" in d), 0)
    try:
        return abs(int(float(rot))) % 180 == 90
    except (TypeError, ValueError):
        return False


def footage_thumb(f):
    """A small picture of a clip for the Footage sidebar, kept in the thumbs folder."""
    import hashlib
    s_ = os.stat(f)
    key = "f" + hashlib.sha1(f"{f}|{s_.st_mtime}|{s_.st_size}".encode()).hexdigest()[:18]
    out = os.path.join(THUMBS, key + ".jpg")
    if os.path.isfile(out):
        return out
    if key in BAD_THUMBS:
        return None
    os.makedirs(THUMBS, exist_ok=True)
    tmp = f"{out}.{os.getpid()}-{threading.get_ident()}.tmp.jpg"
    ran = None
    with THUMB_JOBS:
        for at in ("0",) if f.lower().endswith(STILL_EXTS) else ("0.6", "0"):
            if os.path.isfile(out):
                break
            try:
                ran = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-y", "-ss", at, "-i", f, "-frames:v", "1",
                                      "-vf", "scale=360:360:force_original_aspect_ratio=decrease", "-q:v", "5", tmp], capture_output=True, timeout=40)
            except (OSError, subprocess.TimeoutExpired):
                ran = None
                break
            if os.path.isfile(tmp) and os.path.getsize(tmp) > 0:
                os.replace(tmp, out)
                break
    if os.path.isfile(tmp):
        os.remove(tmp)
    if not os.path.isfile(out) and ran and ran.returncode and os.path.isfile(f):
        BAD_THUMBS.add(key)
    return out if os.path.isfile(out) else None


def music_probe(f, what):
    """Length ("dur", seconds) or waveform ("wave") of an audio file, cached until the file changes."""
    import array, hashlib
    try:
        s_ = os.stat(f)
    except OSError:
        return 0.0 if what == "dur" else None
    key = (f, s_.st_mtime, s_.st_size, what)
    if key in MUSIC_CACHE:
        return MUSIC_CACHE[key]
    with LOCK:
        lk = MEDIA_LOCKS.setdefault(f"music:{what}:" + hashlib.sha1(f.encode()).hexdigest(), threading.Lock())
    with lk:   # one ffmpeg run per file and kind at a time (the waveform asks for the length while it holds its own lock)
        if key in MUSIC_CACHE:
            return MUSIC_CACHE[key]
        if what == "dur":
            try:
                v = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f],
                                         capture_output=True, text=True, timeout=30).stdout.strip() or 0)
            except (OSError, ValueError, subprocess.SubprocessError):
                v = 0.0
        else:
            dur = music_probe(f, "dur")
            rate = max(2, min(50, int(4000 / dur))) if dur > 0 else 20   # at most ~4000 peaks however long the track
            sr = 4000
            try:
                p = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-i", f, "-vn", "-ac", "1", "-ar", str(sr), "-f", "s16le", "-"],
                                   capture_output=True, timeout=120)
                raw = p.stdout if p.returncode == 0 else b""
            except (OSError, subprocess.SubprocessError):
                raw = b""
            if not raw:
                return None
            a = array.array("h"); a.frombytes(raw[: len(raw) // 2 * 2])
            step = max(1, sr // rate)
            peaks = []
            for i in range(0, len(a), step):
                sl = a[i:i + step]
                m = max(max(sl), -min(sl)) if sl else 0
                peaks.append(int(round(100 * (min(m, 32767) / 32767) ** 0.5)))
            v = {"rate": sr / step, "peaks": peaks}
        if len(MUSIC_CACHE) > 400:
            MUSIC_CACHE.clear()
        MUSIC_CACHE[key] = v
        return v


def stamp_rounds(data):
    """AI edits come in rounds: the assistant edits, the person watches and leaves notes, the assistant edits again.
    Each change an assistant logs under "changes" gets the round it belongs to ("round", plus "at" when it was first seen).
    Changes without one join the latest round if that round started under 20 minutes ago and no note has been written
    since; otherwise they start a new round. The timeline marks only the latest round; the edits bar lists them all."""
    now = datetime.now()
    fixed = stamp_fixes(data, now)
    ch = data.get("changes")
    if not isinstance(ch, dict):
        return fixed
    stamp = now.isoformat(timespec="seconds")
    last_note = max((str(n.get("created") or "") for n in data.get("notes") or [] if isinstance(n, dict)), default="")
    changed = False
    for arr in ch.values():
        if not isinstance(arr, list):
            continue
        new = [x for x in arr if isinstance(x, dict) and not (isinstance(x.get("round"), int) and x["round"] > 0)]
        if not new:
            continue
        fresh = {id(x) for x in new}
        done = [x for x in arr if isinstance(x, dict) and id(x) not in fresh]
        last = max((x["round"] for x in done), default=0)
        last_at = min((str(x.get("at") or "") for x in done if x["round"] == last), default="")
        join = False
        if last and last_at:
            try:
                join = (now - datetime.fromisoformat(last_at)).total_seconds() < 1200 and last_note <= last_at
            except ValueError:
                join = False
        for x in new:
            x["round"] = last if join else last + 1
            if not isinstance(x.get("at"), str):
                x["at"] = stamp
        changed = True
    return changed or fixed


def stamp_fixes(data, now):
    """Fixed notes come in rounds too. A note marked done gets "doneAt" (when it was first seen done) and "fixRound".
    A newly fixed note joins the latest fix round if that round started under 20 minutes ago and no note has been
    written since; otherwise it starts a new round. Reopening a note clears both. The timeline pins only the latest
    round's fixed notes; the sidebar lists them all with the time each was fixed.
    Notes fixed before rounds existed are numbered once from when they were written: each batch of notes
    (a gap of over 10 minutes starts a new one) is one round."""
    notes = [n for n in data.get("notes") or [] if isinstance(n, dict)]
    stamp = now.isoformat(timespec="seconds")
    changed = False
    for n in notes:
        if n.get("status") != "done" and ("fixRound" in n or "doneAt" in n):
            n.pop("fixRound", None); n.pop("doneAt", None); changed = True
    done = [n for n in notes if n.get("status") == "done"]
    new = [n for n in done if not (isinstance(n.get("fixRound"), int) and n["fixRound"] > 0)]
    if not new:
        return changed
    if len(new) == len(done) and not data.get("fixRounds"):   # first time: number the old ones by batch
        rnd, prev = 0, None
        for n in sorted(new, key=lambda x: str(x.get("created") or "")):
            try:
                c = datetime.fromisoformat(str(n.get("created")))
            except ValueError:
                c = None
            if prev is None or c is None or (c - prev).total_seconds() > 600:
                rnd += 1
            prev = c or prev
            n["fixRound"] = rnd
            if isinstance(n.get("updated"), str):   # marked done in the player: that's when it was fixed
                n["doneAt"] = n["updated"]
        data["fixRounds"] = 1
        return True
    fresh = {id(n) for n in new}
    old = [n for n in done if id(n) not in fresh]
    last = max((n["fixRound"] for n in old), default=0)
    last_at = min((str(n.get("doneAt") or "") for n in old if n["fixRound"] == last), default="")
    last_note = max((str(n.get("created") or "") for n in notes), default="")
    join = False
    if last and last_at:
        try:
            join = (now - datetime.fromisoformat(last_at)).total_seconds() < 1200 and last_note <= last_at
        except ValueError:
            join = False
    for n in new:
        n["fixRound"] = last if join else last + 1
        if not isinstance(n.get("doneAt"), str):
            n["doneAt"] = stamp
    data["fixRounds"] = 1
    return True


def clip_rel(v):
    """A path to a video or picture inside the project, as the player names it, or None."""
    v = str(v or "")
    ok = v and len(v) <= 600 and not re.search(r"[\x00-\x1f\\]", v) and not v.startswith("/") and ".." not in v.split("/") and v.lower().endswith(VIDEO_EXTS + STILL_EXTS)
    return v if ok else None


def clean_media(d):
    """Clips added to the Footage track from the sidebar: {"1": {file, name, dur, w, h, audio, img}}. A footage span whose times
    are n * 100000 and up plays clip n, from its own time (that much less)."""
    out = {}
    for k, v in list(d.items())[:2000] if isinstance(d, dict) else []:
        f = clip_rel(v.get("file")) if isinstance(v, dict) else None
        if not f or not re.fullmatch(r"[1-9]\d{0,5}", str(k)):
            continue
        try:
            o = {"file": f, "name": str(v.get("name") or f.split("/")[-1])[:160], "dur": round(min(CLIP_AT - 1.0, max(0.0, float(v.get("dur") or 0))), 4),
                 "w": int(v.get("w") or 0), "h": int(v.get("h") or 0), "audio": v.get("audio") is True}
        except (TypeError, ValueError):
            continue
        if v.get("img") is True:
            o["img"] = True
        out[str(k)] = o
    return out


def clean_top(it):
    """A clip playing on top of the footage: file, start (source time), dur, off, and its box as fractions of the frame."""
    f = clip_rel(it.get("file"))
    if not f:
        return None
    num = lambda k, lo, hi, d=0.0: round(min(hi, max(lo, float(d if it.get(k) is None else it.get(k)))), 4)
    b = {"u": str(it.get("u") or uuid.uuid4().hex[:8])[:16], "kind": "clip", "id": str(it.get("name") or f.split("/")[-1])[:160], "name": str(it.get("name") or f.split("/")[-1])[:160], "file": f,
         "start": num("start", 0, 1e12), "dur": num("dur", 0.05, 36000, 3), "len": num("len", 0.05, 36000, 3), "off": num("off", 0, 36000), "vol": num("vol", 0, 2, 1),
         "row": int(num("row", 0, 5)), "x": num("x", -8, 8), "y": num("y", -8, 8), "w": num("w", 0.01, 16, 1), "h": num("h", 0.01, 16, 1)}
    for k in ("fadeIn", "fadeOut"):
        if it.get(k):
            b[k] = num(k, 0, 10)
    if it.get("sp") and abs(float(it["sp"]) - 1) > 1e-3:
        b["sp"] = num("sp", 0.1, 16, 1)
    if it.get("op") is not None and float(it["op"]) < 0.999:
        b["op"] = num("op", 0, 1, 1)
    c = it.get("crop")
    if isinstance(c, dict):
        c = {k: round(min(0.45, max(0.0, float(c.get(k) or 0))), 4) for k in "lrtb"}
        if any(c.values()):
            b["crop"] = c
    if it.get("ar"):   # its own shape, width over height
        b["ar"] = num("ar", 0.01, 100, 1)
    for k in ("mute", "flipH", "flipV", "img", "audio"):
        if it.get(k) is True:
            b[k] = True
    return b


def clean_sfx(items):
    """Sound effects placed on the timeline: [{u, id, name, file, start, dur, off, vol, row}] (times in source seconds).
    kind "ext" is audio taken out of the footage; kind "music" is a track from the project's Music/ folder (file "Music/<name>").
    kind "blur" is no sound at all: a part of the frame blurred out (x, y, w, h as fractions of the frame, square or circle)."""
    out = []
    for it in items if isinstance(items, list) else []:
        if not isinstance(it, dict):
            continue
        try:
            if it.get("kind") == "clip":
                b = clean_top(it)
                if b:
                    out.append(b)
                continue
            if it.get("kind") == "blur":
                fr = lambda k, lo=0.0: round(min(1.0, max(lo, float(it.get(k, 0) or 0))), 4)
                b = {"u": str(it.get("u") or uuid.uuid4().hex[:8])[:16], "kind": "blur", "id": "blur", "name": "Blur", "file": "",
                     "start": round(max(0.0, float(it.get("start", 0))), 4), "dur": round(max(0.05, float(it.get("dur", 3))), 4),
                     "len": 36000, "off": 0, "vol": 1, "row": int(min(3, max(0, int(it.get("row", 0) or 0)))),
                     "x": fr("x"), "y": fr("y"), "w": fr("w", 0.005), "h": fr("h", 0.005),
                     "shape": "circle" if it.get("shape") == "circle" else "square",
                     "amt": round(min(2.5, max(0.3, float(it.get("amt", 1) or 1))), 2)}
                b["w"] = round(min(b["w"], 1 - b["x"]), 4); b["h"] = round(min(b["h"], 1 - b["y"]), 4)
                if b["w"] > 0.002 and b["h"] > 0.002:
                    out.append(b)
                continue
            ext = it.get("kind") == "ext"   # audio taken out of the footage: plays the footage's own sound from `off`
            music = it.get("kind") == "music"   # a track from the project's Music/ folder
            f = "" if ext else str(it.get("file") or "")
            if music:
                if not MUSIC_RE.fullmatch(f) or ".." in f.split("/"):
                    continue
            elif not ext and not re.fullmatch(r"sfx/sounds/[a-z0-9-]+\.(mp3|m4a|wav|ogg)", f):
                continue
            x = {"u": str(it.get("u") or uuid.uuid4().hex[:8])[:16], "id": str(it.get("id") or "")[:60],
                        "name": str(it.get("name") or "")[:80], "file": f,
                        "start": round(max(0.0, float(it.get("start", 0))), 4), "dur": round(max(0.02, float(it.get("dur", 0.5))), 4),
                        "len": round(max(0.02, float(it.get("len", it.get("dur", 0.5)))), 4),
                        "off": round(max(0.0, float(it.get("off", 0) or 0)), 4), "vol": round(min(2.0, max(0.0, float(it.get("vol", 1)))), 3),
                        "row": int(min(7, max(0, int(it.get("row", 0) or 0))))}
            if ext:
                x["kind"] = "ext"
            if music:   # two Music rows; the artist rides along for the notes
                x["kind"] = "music"
                x["row"] = min(1, x["row"])
                if it.get("artist"):
                    x["artist"] = str(it["artist"])[:80]
            for k in ("fadeIn", "fadeOut"):
                if it.get(k):
                    x[k] = round(min(10.0, max(0.0, float(it[k]))), 3)
            if ext and it.get("sp") and abs(float(it["sp"]) - 1) > 1e-3:
                x["sp"] = round(min(16.0, max(0.1, float(it["sp"]))), 4)
            for k in ("mute", "denoise", "voice", "norm", "rev"):
                if it.get(k) is True:
                    x[k] = True
            out.append(x)
        except (TypeError, ValueError):
            continue
    return out[:500]


def clean_lanes(d):
    """Track switches from the timeline headers.

    Whole tracks: {"prog": {"hide": true}, "wave": {"mute": true}, "lib": {"hide": true}}.
    Packed tracks (b-roll, overlays, captions, sounds) switch the clips themselves, so the switch follows a clip when
    rows repack: {"clips": {"#stat": {"hide": true, "id": "stat", "type": "other"}, "sfx:<u>": {"mute": true, ...}}}.
    Older saves used row keys ("other:1"); they're still accepted and the player moves them onto clips on load.
    """
    out = {}
    for k, v in (d or {}).items() if isinstance(d, dict) else []:
        if k == "clips" and isinstance(v, dict):
            cl = {}
            for ck, cv in list(v.items())[:2000]:
                if not (isinstance(ck, str) and len(ck) <= 200 and re.fullmatch(r"(#|@|sfx:)\S.*", ck) and isinstance(cv, dict)):
                    continue
                o = {x: True for x in ("mute", "hide") if cv.get(x) is True}
                if not o:
                    continue
                if isinstance(cv.get("id"), str):
                    o["id"] = cv["id"][:120]
                if cv.get("type") in ("video", "other", "cap", "blur", "audio", "sfx", "ext", "music", "top"):
                    o["type"] = cv["type"]
                cl[ck] = o
            if cl:
                out["clips"] = cl
        elif isinstance(k, str) and re.fullmatch(r"(prog|wave|lib|(video|other|cap|blur|audio|sfx|ext|music|top):\d{1,2})", k) and isinstance(v, dict):
            o = {x: True for x in ("mute", "hide") if v.get(x) is True}
            if o:
                out[k] = o
    return out


def seg_speed(s_):
    try:
        v = float(s_.get("sp", 1) or 1)
    except (TypeError, ValueError):
        v = 1.0
    return min(16.0, max(0.1, v))


def out_speed(v):
    """The chosen output speed, 0.1x to 100x to 0.01 (1 when unset or not a number)."""
    try:
        v = float(v)
    except (TypeError, ValueError):
        return 1
    if not v == v:
        return 1
    return round(min(100.0, max(0.1, v)) * 100) / 100


def atempo_chain(sp):
    """atempo takes 0.5–2 per stage: chain stages for anything outside that."""
    parts, r = [], sp
    while r > 2.0:
        parts.append("atempo=2.0"); r /= 2.0
    while r < 0.5:
        parts.append("atempo=0.5"); r /= 0.5
    parts.append(f"atempo={r:.6f}")
    return ",".join(parts)


def clean_frame(fr):
    """On-frame edits from the player: {element key: {dx, dy, s, op, text, was}} (canvas pixels, scale factor, opacity, new text)."""
    if not isinstance(fr, dict):
        return None
    out = {}
    for k, o in list(fr.items())[:500]:
        if not isinstance(k, str) or len(k) > 200 or not isinstance(o, dict):
            continue
        x = {}
        for n in ("dx", "dy", "s"):
            v = o.get(n)
            if isinstance(v, (int, float)) and not isinstance(v, bool) and abs(v) < 1e5:
                x[n] = round(float(v), 4)
        if o.get("hide") is True:
            x["hide"] = True
        v = o.get("op")
        if isinstance(v, (int, float)) and not isinstance(v, bool) and 0 <= v < 1:
            x["op"] = round(float(v), 3)
        if isinstance(o.get("color"), str) and re.fullmatch(r"#[0-9a-fA-F]{6}", o["color"]):
            x["color"] = o["color"]
        for n in ("text", "was", "name"):
            if isinstance(o.get(n), str):
                x[n] = o[n][:2000]
        if x.get("dx") or x.get("dy") or x.get("s", 1) != 1 or "text" in x or x.get("hide") or x.get("color") or "op" in x:
            out[k] = x
    return out or None


def sha1(f):
    import hashlib
    h = hashlib.sha1()
    with open(f, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def gate(edit_dir, trial):
    """Used by render-trials.sh: exit 0 only if the reviewer approved exactly this build of trial-<n>.html."""
    edit_dir = os.path.abspath(edit_dir)
    html_rel = os.path.join("Project", os.path.basename(edit_dir) + " - Versions", "out", f"trial-{trial}.html")
    video = os.path.dirname(os.path.dirname(edit_dir))
    f = os.path.join(video, html_rel)
    try:
        data = json.load(open(os.path.join(edit_dir, "edit", "review-notes.json")))
    except (OSError, ValueError):
        data = {}
    if (data.get("edits") or {}).get(html_rel):
        print(f"V{trial}: has timeline edits from the player that aren't in the build yet. Apply them (see review-notes.md), rebuild, then get it approved.")
        return 1
    a = (data.get("approved") or {}).get(html_rel)
    open_n = sum(1 for n in data.get("notes", []) if n.get("comp") == html_rel and n.get("status") != "done")
    if a and os.path.isfile(f) and a.get("sha1") == sha1(f):
        print(f"V{trial}: approved in live review {a.get('at', '')}" + (f" ({open_n} notes still open)" if open_n else "")
              + (f", renders at {a['speed']:g}x" if a.get("speed") else ""))
        return 0
    why = "changed since it was approved" if a else "not approved yet"
    print(f"V{trial}: {why} in live review ({open_n} open notes). Review it first:\n"
          f"  python3 \"{os.path.abspath(__file__)}\" \"{video}\"\n"
          f"  then press Approve in the player (REVIEWED=1 skips this only when the reviewer says so).")
    return 1


def speed_of(edit_dir, trial):
    """Used by render-trials.sh: the speed the reviewer chose for this version (1 = as built)."""
    edit_dir = os.path.abspath(edit_dir)
    html_rel = os.path.join("Project", os.path.basename(edit_dir) + " - Versions", "out", f"trial-{trial}.html")
    try:
        data = json.load(open(os.path.join(edit_dir, "edit", "review-notes.json")))
    except (OSError, ValueError):
        data = {}
    return out_speed((data.get("outSpeed") or {}).get(html_rel))


def fmt(t):
    if t is None:
        return ""
    m, s = divmod(float(t), 60)
    return f"{int(m)}:{s:05.2f}"


def note_when(n):
    """A note's time in words. On a clip added from the Footage sidebar: that file's own time."""
    loc = lambda t: float(t or 0) % CLIP_AT if float(t or 0) >= CLIP_AT else float(t or 0)
    try:
        when = fmt(loc(n.get("t"))) + (f"–{fmt(loc(n['end']))}" if n.get("end") is not None else "")
        if float(n.get("t") or 0) >= CLIP_AT:
            when = f"{n.get('clipFile') or n.get('clip') or 'added clip'} {when}"
        return when
    except (TypeError, ValueError):
        return ""


def render_md(data, st):
    lines = [f"# Review notes: {data.get('video', '')}", "",
             "Written by the review player (review.py).",
             "Work through the open notes, then set each one's status to `done` in review-notes.json",
             "(add a short `reply`); the player picks the change up live. Times are composition time of that version.",
             "Notes marked ✎ have a drawing the reviewer made on that frame (scribbles, lines, arrows and boxes, in their chosen colours): open its PNG",
             "to see it. Positions are pixels on the composition canvas (see each drawing's size). A drawing on live code is marks only (transparent), so",
             "lay it over a snapshot of that frame to see exactly what was marked; on a rendered file the frame is already under it.", ""]
    notes = data.get("notes", [])
    by = {}
    for n in notes:
        by.setdefault(n.get("label") or n.get("comp", "?"), []).append(n)
    for label in sorted(by):
        group = sorted(by[label], key=lambda n: (n.get("status") == "done", n.get("t", 0)))
        lines += [f"## {label}  ({sum(1 for n in group if n.get('status') != 'done')} open)", ""]
        for n in group:
            box = "x" if n.get("status") == "done" else " "
            when = note_when(n)
            lines.append(f"- [{box}] **{when}** `{n.get('kind', 'fix')}` {n.get('text', '').strip()}  (id {n['id']})")
            ctx = n.get("context") or {}
            if ctx.get("captions"):
                lines.append(f"  - on screen: \"{ctx['captions']}\"")
            if ctx.get("clips"):
                lines.append(f"  - clips: {', '.join(ctx['clips'][:12])}")
            ab = n.get("about")
            if isinstance(ab, dict) and (ab.get("key") or ab.get("name")):
                what = {"element": "element on the frame", "seg": "piece of the main footage", "broll": "b-roll clip", "caption": "caption",
                        "overlay": "overlay", "audio": "sound", "blur": "blur box"}.get(str(ab.get("kind") or ""), "piece")
                lines.append(f"  - about: the {what} {str(ab.get('name') or '').strip()!r}" + (f" (`{ab['key']}`)" if ab.get("key") else "")
                             + ": this note is about that piece only")
            cp = n.get("component")
            if isinstance(cp, dict) and re.fullmatch(r"[a-z0-9][a-z0-9-]{0,60}", str(cp.get("id") or "")):
                where = f" at x {cp['x']}, y {cp['y']} (canvas px: the centre of where it should sit)" if cp.get("x") is not None else ""
                if cp.get("dx") or cp.get("dy"):
                    where += f", shown in the player moved by ({cp.get('dx', 0)}, {cp.get('dy', 0)}) px from the component's own position"
                try:
                    if cp.get("scale") and abs(float(cp["scale"]) - 1) > 0.01:
                        where += f", at {round(float(cp['scale']) * 100)}% of its default size"
                except (TypeError, ValueError):
                    pass
                if cp.get("layer") is not None and not cp.get("captions"):
                    where += f", on layer {int(cp['layer']) + 1} from the top of the Library lane (the top layer plays in front)"
                if cp.get("captions"):
                    where = " for the WHOLE video: restyle every caption in this style (keep the real word timings)"
                    try:
                        mv = (float(cp.get("dx") or 0), float(cp.get("dy") or 0), float(cp.get("scale") or 1))
                    except (TypeError, ValueError):
                        mv = (0.0, 0.0, 1.0)
                    if abs(mv[0]) > 1 or abs(mv[1]) > 1:
                        where += f"; the caption block was moved by ({round(mv[0])}, {round(mv[1])}) px from the style's own position (1080x1920 canvas)"
                    if abs(mv[2] - 1) > 0.01:
                        where += f"; captions at {round(mv[2] * 100)}% of the style's size"
                lines.append(f"  - library component: `{cp['id']}` ({cp.get('name', '')}){where}. Build it from "
                             f"`{os.path.join(LIB, 'components', cp['id'], 'component.js')}` (contract: `{os.path.join(LIB, 'SPEC.md')}`), "
                             f"retimed onto the speaker's words and restyled to this video; params chosen: `{json.dumps(cp.get('params') or {})}`")
            lines += drawing_md(n, st)
            if n.get("reply"):
                lines.append(f"  - reply: {n['reply']}")
        lines.append("")
    eds = data.get("edits") or {}
    for rel, e in sorted(eds.items()):
        lines += [f"## Timeline edits to bake: {e.get('label', rel)}", "",
                  "The reviewer cut/moved/trimmed this version in the player (times are this build's composition time).",
                  "Rebuild it to play like this: re-cut the footage from source (clean joins), retime captions, overlays and sound,",
                  "then rebuild and remove this version's entry from `edits` in review-notes.json. Render stays blocked until then.",
                  "Edits can also include a delivery format (reframe/crop: aspect, size, centre x/y). For video files the player can",
                  "export the cut itself (next to the source, as \"<name> (edited).mp4\"), so no rebuild is needed.",
                  f"They can also hold speed changes (slow motion / speed up), sound effects (files in {LIB}), music (files in "
                  f"{os.path.join(st.root, MUSIC_DIR)}: mix each music clip in as described, from that part of the track, at that level, with its fades) "
                  "and muted or hidden tracks.", ""]
        lines += [f"- {x}" for x in e.get("summary") or []]
        lines.append("")
    appr = data.get("approved") or {}
    if appr:
        lines += ["## Approved for render", ""]
        lines += [f"- {a.get('label', rel)}: {a.get('at', '')}" + (f" (render at {a['speed']:g}x speed)" if a.get("speed") else "") for rel, a in sorted(appr.items())]
        lines.append("")
    osp = data.get("outSpeed") or {}
    if osp:
        lines += ["## Output speed", "",
                  "The reviewer chose a speed for the whole video. Export cut applies it; render-trials.sh retimes the render with it",
                  "(picture and pitch-kept sound) before mastering. Don't build the speed into the composition.", ""]
        lines += [f"- {rel}: {v:g}x" for rel, v in sorted(osp.items())]
        lines.append("")
    return "\n".join(lines)


COLOUR_NAMES = {"#ff3b30": "red", "#ffcc00": "yellow", "#c6f432": "lime", "#34c7ff": "blue", "#ff4fd8": "pink",
                "#ffffff": "white", "#111111": "black"}


def drawing_md(n, st):
    try:
        return _drawing_md(n, st)
    except Exception:  # a hand-edited drawing must never stop the notes file being written
        return ["  - ✎ drawing (couldn't read its marks)"]


def _drawing_md(n, st):
    dr = n.get("drawing") or {}
    shapes = dr.get("shapes") or []
    if not shapes:
        return []
    W, H = (dr.get("canvas") or [1080, 1920])[:2]
    img = dr.get("image")
    where = "frame + marks" if dr.get("withFrame") else "marks only, transparent"
    out = [f"  - ✎ drawing: `{os.path.join(st.video, img)}` ({where})" if img else "  - ✎ drawing (no image saved)"]
    for s in shapes[:15]:
        col = COLOUR_NAMES.get(str(s.get("color", "")).lower(), s.get("color", "?"))
        try:
            if s.get("type") == "box":
                x0, y0 = s["x"] * W, s["y"] * H
                x1, y1 = x0 + s["w"] * W, y0 + s["h"] * H
                out.append(f"    - {col} {'circle' if s.get('shape') == 'circle' else 'box'}: x {x0:.0f}–{x1:.0f}, y {y0:.0f}–{y1:.0f}")
            elif s.get("type") == "arrow":
                (ax, ay), (bx, by) = s["pts"][0], s["pts"][-1]
                if s.get("head") is False:
                    out.append(f"    - {col} straight line from ({ax * W:.0f}, {ay * H:.0f}) to ({bx * W:.0f}, {by * H:.0f})")
                else:
                    out.append(f"    - {col} arrow from ({ax * W:.0f}, {ay * H:.0f}) pointing at ({bx * W:.0f}, {by * H:.0f})")
            else:
                xs = [p[0] * W for p in s["pts"]]
                ys = [p[1] * H for p in s["pts"]]
                out.append(f"    - {col} {'dashed scribble' if s.get('dash') else 'scribble'} across x {min(xs):.0f}–{max(xs):.0f}, y {min(ys):.0f}–{max(ys):.0f}")
        except (KeyError, TypeError, IndexError, ValueError):
            continue
    if len(shapes) > 15:
        out.append(f"    - …and {len(shapes) - 15} more marks (see the image)")
    return out


def inject(src_html, base_href):
    shim = (f'<base href="{base_href}">'
            '<script>window.__timelines = window.__timelines || {};</script>'
            '<script src="/_hf/hyperframe.runtime.iife.js"></script>')
    m = re.search(r"<head[^>]*>", src_html, re.I)
    if m:
        return src_html[:m.end()] + shim + src_html[m.end():]
    return shim + src_html


class H(BaseHTTPRequestHandler):
    gen = 0   # bumps when the Hub switches project, so open pages reload
    st: State = None
    srv = None
    port = None
    local = True   # listening on loopback only (no --host)

    def log_message(self, *a):
        pass

    def send(self, code, body=b"", ctype="text/plain; charset=utf-8", extra=None):
        if isinstance(body, str):
            body = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

    def jsend(self, obj):
        self.send(200, json.dumps(obj), "application/json")

    def do_HEAD(self):
        self.do_GET()

    last = seen = time.time()   # any request; a page asking for the version (so it is open)
    pages = {}   # every open page: its id -> (when it last asked, is it showing the Hub)

    @staticmethod
    def editing(but=None):
        """Is a page showing this project's editor? A page that went back to the Hub has closed it. but: the page asking, left out."""
        gone = time.time() - PAGE_GONE
        for k, (at, hub) in list(H.pages.items()):
            if at < gone:
                H.pages.pop(k, None)
            elif not hub and (but is None or k not in (but, "start")):
                return True
        return False

    def do_GET(self):
        ask = self.headers.get("X-Cutnote-Ask") == "1"   # another Cutnote asking what is open here
        if not ask:
            H.last = time.time()
        st = self.st
        u = urlparse(self.path)
        path = unquote(u.path)
        q = parse_qs(u.query)
        if path in ("/", "/index.html"):
            with open(os.path.join(HERE, "review.html"), "rb") as f:
                return self.send(200, f.read(), "text/html; charset=utf-8")
        if path == "/version.json":   # this install's own release notes (the What's new screen reads them)
            with open(os.path.join(HERE, "version.json"), "rb") as f:
                return self.send(200, f.read(), "application/json")
        if path in ("/timeline.js", "/library.js", "/update.js", "/sfx.js", "/clipfx.js", "/clippanel.js", "/edpanel.js", "/blurfx.js", "/music.js", "/changes.js", "/footage.js"):
            with open(os.path.join(HERE, path[1:]), "rb") as f:
                return self.send(200, f.read(), "text/javascript; charset=utf-8")
        if path == "/api/version":
            if not ask:   # a page that closes says so; any other page still open here asks again within a minute or so
                H.seen = min(H.seen, time.time() - PAGE_GONE + 70) if q.get("bye") else time.time()
                page = q.get("page", [""])[0][:40]
                if q.get("bye"):
                    H.pages.pop(page, None)
                elif page:
                    H.pages[page] = (time.time(), bool(q.get("hub")))
            return self.jsend({"version": VERSION, "boot": f"{BOOT}/{H.gen}", "project": pid_of(st.video), "idle": round(time.time() - H.seen, 1), "open": H.editing() or exporting()})
        if path == "/hub.js":
            with open(os.path.join(HERE, "hub.js"), "rb") as f:
                return self.send(200, f.read(), "text/javascript; charset=utf-8")
        if path.startswith("/api/hub") and not self.loopback():
            return self.send(403, "the Hub only works on this computer")
        if path == "/api/hub":
            got = hub_last(st.video) if q.get("last") else None
            if not got:
                got = hub_list(st.video)
                hub_warm()
            on = H.editing(q.get("page", [None])[0])
            return self.jsend(dict(got, projects=[dict(x, current=x["loaded"] and on) for x in got["projects"]]))
        if path == "/api/hub/thumb":
            pid = q.get("id", [""])[0]
            at = (HUB_CACHE.get("paths") or {}).get(pid) or (hub_find(pid) or {}).get("path")
            t = hub_thumb(at) if at and os.path.isdir(at) else None
            return self.file(t, keep=q.get("v") == [os.path.splitext(os.path.basename(t))[0]]) if t else self.send(404, "no picture")
        if path in ("/api/hub/videos", "/api/hub/video"):   # the quick preview on a card
            pid = q.get("id", [""])[0]
            at = (HUB_CACHE.get("paths") or {}).get(pid) or (hub_find(pid) or {}).get("path")
            try:
                if not at or not os.path.exists(at):
                    return self.send(404, "not found")
                if path == "/api/hub/videos":
                    return self.jsend({"videos": hub_videos(at)})
                f = hub_video(at, q.get("f", [""])[0])
            except (SystemExit, ValueError):   # no video in the folder; a name with a zero byte
                return self.jsend({"videos": []}) if path == "/api/hub/videos" else self.send(404, "not found")
            return self.file(f) if f else self.send(404, "not found")
        if path == "/api/update":
            if q.get("check"):
                UPD.check(force=True)
            return self.jsend(UPD.status())
        if path == "/api/library":
            comps = []
            cdir = os.path.join(LIB, "components")
            for name in sorted(os.listdir(cdir)) if os.path.isdir(cdir) else []:
                f = os.path.join(cdir, name, "component.js")
                if os.path.isfile(f):
                    comps.append({"id": name, "script": f"/lib/components/{quote(name)}/component.js", "mtime": int(os.path.getmtime(f))})
            return self.jsend({"base": "/lib/", "components": comps, "available": os.path.isdir(LIB)})
        if path.startswith("/lib/"):
            f = os.path.normpath(os.path.join(LIB, path[len("/lib/"):]))
            if not f.startswith(LIB + os.sep) or not os.path.isfile(f):
                return self.send(404, "not found")
            return self.file(f)
        if path == "/api/media":
            return self.jsend(st.media(q.get("comp", [""])[0], q.get("src", [""])[0]))
        if path == "/api/footage":
            return self.jsend(st.footage())
        if path == "/api/footage/info":
            x = st.footage_info(q.get("file", [""])[0])
            return self.jsend(x) if x else self.send(404, json.dumps({"error": "not in this project"}), "application/json")
        if path == "/api/footage/media":
            return self.jsend(st.footage_media(q.get("file", [""])[0]))
        if path == "/api/footage/thumb":
            f = st.footage_file(q.get("file", [""])[0])
            t = footage_thumb(f) if f else None
            return self.file(t) if t else self.send(404, "no picture")
        if path == "/api/music":
            return self.jsend(st.music())
        if path == "/api/music/wave":
            w = st.music_wave(q.get("file", [""])[0])
            return self.jsend(w) if w else self.send(404, json.dumps({"error": "not a music file"}), "application/json")
        if path == "/api/info":
            comps = st.comps()
            return self.jsend({"version": VERSION, "video": os.path.basename(st.video), "name": hub_name(st.video), "project": pid_of(st.video), "edit": st.edit, "notes": st.notes_md,
                               "comps": comps, "open": st.opens(comps), "inside": None if comps else st.inside(), "app": os.path.abspath(__file__), "hf": bool(st.hf), "layout": st.layout, "root": st.root})
        if path == "/api/export":
            return self.jsend(st.export_status(q.get("comp", [""])[0]))
        if path == "/api/stat":
            out = {}
            for rel in q.get("id", []):
                f = st.safe(rel)
                out[rel] = os.path.getmtime(f) if f and os.path.exists(f) else None
            try:
                out["__notes"] = os.path.getmtime(st.notes_json)
            except OSError:
                out["__notes"] = None
            out["__files"] = st.files_sig()
            return self.jsend(out)
        if path == "/api/notes":
            with LOCK:
                data = st.load()
                if stamp_rounds(data):   # a new batch of AI edits: number its round, so the timeline marks only the latest
                    st.save(data)
            # is each approval still for the current build?
            for rel, a in (data.get("approved") or {}).items():
                f = st.safe(rel)
                a["current"] = bool(f and os.path.isfile(f) and sha1(f) == a.get("sha1"))
            return self.jsend(data)
        if path.startswith("/_hf/"):
            if not st.hf:
                return self.send(404, "HyperFrames CLI not found: run `npx hyperframes --version` once")
            f = os.path.join(st.hf, os.path.basename(path))
            return self.file(f)
        if path.startswith("/comp/"):
            rel = path[len("/comp/"):]
            f = st.safe(rel)
            if not f or not os.path.isfile(f):
                return self.send(404, "not found")
            d = os.path.dirname(rel)
            # trial-N.html lives in "<Edit> - Versions/out/" but its asset paths are relative to the Versions folder
            if os.path.basename(d) == "out" and not os.path.exists(os.path.join(os.path.dirname(f), "assets")):
                d = os.path.dirname(d)
            with open(f, encoding="utf-8", errors="replace") as fh:
                body = inject(fh.read(), "/f/" + (quote(d) + "/" if d else ""))
            return self.send(200, body, "text/html; charset=utf-8")
        if path.startswith("/f/"):
            f = st.safe(path[3:])
            if not f or not os.path.isfile(f):
                return self.send(404, "not found")
            return self.file(f)
        self.send(404, "not found")

    def do_POST(self):
        u = urlparse(self.path)
        path = u.path
        if path not in ("/api/notes", "/api/export", "/api/update", "/api/hub", "/api/hub/upload", "/api/frame", "/api/footage/upload"):
            return self.send(404)
        org = self.headers.get("Origin")
        if org and urlparse(org).netloc != (self.headers.get("Host") or ""):
            return self.send(403, "forbidden")
        # a page on another site that points its own hostname at 127.0.0.1 (DNS rebinding) sends its own Host: refuse it
        host = (self.headers.get("Host") or "").rsplit(":", 1)[0].strip("[]").lower()
        if H.local and host not in ("127.0.0.1", "localhost", "::1"):
            return self.send(403, "forbidden")
        if path.startswith("/api/hub") and not self.loopback():
            return self.send(403, "the Hub only works on this computer")
        if path == "/api/hub/upload":
            # raw file body; a custom header forces a CORS preflight we never answer, so other sites can't send one
            if self.headers.get("X-Cutnote") != "1":
                return self.send(403, "forbidden")
            return self.hub_upload(parse_qs(u.query))
        if path == "/api/footage/upload":
            if self.headers.get("X-Cutnote") != "1":
                return self.send(403, "forbidden")
            if not self.loopback():
                return self.send(403, "footage can only be added on this computer")
            st = self.st
            if self.headers.get("X-Cutnote-Project") != pid_of(st.video):
                return self.send(409, json.dumps({"error": "This tab was showing another project: reloading"}), "application/json", extra={"X-Cutnote-Stale": "1", "Connection": "close"})
            return self.keep_upload(st.video, parse_qs(u.query), VIDEO_EXTS + STILL_EXTS, inside=True)
        # only the player's own page may write: JSON content type (forces a CORS preflight we never answer) and same origin
        if "application/json" not in (self.headers.get("Content-Type") or ""):
            return self.send(415, "json only")
        n = int(self.headers.get("Content-Length") or 0)
        try:
            body = json.loads(self.rfile.read(n) or b"{}")
        except ValueError:
            return self.send(400, "bad json")
        if not isinstance(body, dict):
            return self.send(400, "bad json")
        if path == "/api/hub":
            code, obj = hub_action(body)
            return self.send(code, json.dumps(obj), "application/json")
        st = self.st   # one project for the whole request, even if the Hub switches meanwhile
        pj = self.headers.get("X-Cutnote-Project")
        if pj and path in ("/api/notes", "/api/export", "/api/frame") and pj != pid_of(st.video):
            return self.send(409, json.dumps({"error": "This tab was showing another project: reloading"}), "application/json", extra={"X-Cutnote-Stale": "1"})
        if path in ("/api/notes", "/api/export", "/api/frame") and not os.path.isdir(st.video):   # trashed, moved or unplugged: never make it again
            return self.send(409, json.dumps({"error": "This project's folder is missing"}), "application/json")
        if path == "/api/frame":
            code, obj = st.save_frame(body)
            return self.send(code, json.dumps(obj), "application/json")
        if path == "/api/export":
            code, obj = st.export_start(body.get("comp", ""))
            return self.send(code, json.dumps(obj), "application/json")
        if path == "/api/update":
            act = body.get("action")
            if act in ("auto", "apply") and not self.loopback():
                return self.send(403, "updates only work on this computer")
            if act == "auto":
                d = load_settings(); d["autoUpdate"] = bool(body.get("on")); save_settings(d)
            elif act == "check":
                UPD.check(force=True)
            elif act == "apply":
                ok, why = UPD.apply()
                if not ok:
                    return self.send(409, json.dumps({"error": why}), "application/json")
            return self.jsend(UPD.status())
        self.jsend(st.op(body))

    def loopback(self):
        return (self.client_address[0] if self.client_address else "") in ("127.0.0.1", "::1", "::ffff:127.0.0.1")

    def hub_upload(self, q):
        """Footage dropped on New project: copied into <project>/Footage, never overwriting anything."""
        x = hub_find((q.get("id") or [""])[0])
        if not x or not x.get("exists"):
            return self.send(404, "no such project")
        return self.keep_upload(x["path"], q, MEDIA_EXTS)

    def keep_upload(self, project, q, exts, inside=False):
        """The file in this request's body, saved in <project>/Footage under its own name (a taken name gets a number)."""
        name = os.path.basename((q.get("name") or [""])[0]).strip()
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            return self.send(400, "bad length")
        if not name or name.startswith(".") or not name.lower().endswith(exts) or n <= 0:
            return self.send(400, "not a video, sound or picture")
        dest_dir = os.path.join(project, "Footage")
        os.makedirs(dest_dir, exist_ok=True)
        real = os.path.realpath(dest_dir)
        if private_path(real) or (inside and not real.startswith(os.path.realpath(project) + os.sep)):
            return self.send(403, "that Footage folder is a link to somewhere else")
        try:
            room = shutil.disk_usage(real).free
        except OSError:
            room = None
        if room is not None and n > room - 200 * 1024 * 1024:
            return self.send(507, "not enough space on the disk")
        stem, ext = os.path.splitext(name)
        out, k = os.path.join(dest_dir, name), 2
        while True:
            try:
                fd = os.open(out, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
                break
            except FileExistsError:
                out = os.path.join(dest_dir, f"{stem} {k}{ext}"); k += 1
        try:
            with os.fdopen(fd, "wb") as fh:
                left = n
                while left > 0:
                    chunk = self.rfile.read(min(1 << 20, left))
                    if not chunk:
                        raise IOError("upload cut short")
                    fh.write(chunk); left -= len(chunk)
        except Exception:
            try:
                os.remove(out)
            except OSError:
                pass
            return self.send(500, "upload failed")
        return self.jsend({"ok": True, "file": os.path.basename(out)})

    def file(self, f, keep=False):
        """Static file with byte ranges (needed for video seeking). keep: its address changes with it, so the browser may hold on to it."""
        try:
            size = os.path.getsize(f)
        except OSError:
            return self.send(404, "not found")
        ctype = mimetypes.guess_type(f)[0] or "application/octet-stream"
        rng = self.headers.get("Range")
        start, end = 0, size - 1
        code = 200
        if rng:
            m = re.match(r"bytes=(\d*)-(\d*)", rng)
            if m:
                if m.group(1):
                    start = int(m.group(1))
                    if m.group(2):
                        end = min(int(m.group(2)), size - 1)
                    elif ctype.startswith(("video/", "audio/")):
                        # "the rest of it": send a piece and let the player ask for the next. A browser opens only six connections
                        # to a server, and a few paused videos holding theirs open would leave the Hub waiting for ever.
                        end = min(start + MEDIA_PIECE, size) - 1
                elif m.group(2):
                    start = max(0, size - int(m.group(2)))
                if start >= size:
                    return self.send(416, "", extra={"Content-Range": f"bytes */{size}"})
                code = 206
        length = end - start + 1
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        if code == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Cache-Control", "private, max-age=2592000" if keep else "no-cache")
        self.end_headers()
        if self.command == "HEAD":
            return
        try:
            with open(f, "rb") as fh:
                fh.seek(start)
                left = length
                while left > 0:
                    chunk = fh.read(min(1 << 20, left))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    left -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass


# ---------- updates ----------
# ---------- Cutnote Hub: the projects this computer knows about ----------
# Kept in ~/.config/cutnote/projects.json: {"projects": [{path, name, added, opened}], "roots": [folders to watch], "hidden": [paths],
# "newIn": where New project makes folders, "stacks": [{id, name, paths, added}] (groups the person makes by hand: a project
# sits in at most one stack, and stacks only change what the Hub shows, never the folders). A stack can sit inside another
# ("parent": its id) and can fill itself from folders on disk ("folders": [paths]): any project under one is in that stack unless
# someone put it elsewhere, or took it out ("loose": [paths])}. Every folder Cutnote opens is added; `review.py --add <folder>` adds one from a
# script (an AI making a new video calls it); folders under a watched root that hold a Project/ folder show up by themselves.
# Renaming only changes the name shown in the Hub: folders on disk are never renamed or moved.
PROJECTS = os.path.join(os.path.dirname(SETTINGS), "projects.json")
THUMBS = os.path.join(os.path.dirname(SETTINGS), "thumbs")
HUB_LOCK = threading.Lock()
HUB_BUILD = threading.Lock()
HUB_LAST = os.path.join(os.path.dirname(SETTINGS), "hub-last.json")
NO_PICTURE = set()   # projects with no video or image to make a card picture from (looked at again after every list)
BAD_THUMBS = set()   # files ffmpeg could make nothing of, so they are not tried again until they change
WARMING = threading.Lock()
THUMB_JOBS = threading.Semaphore(3)   # ffmpeg runs at once
CONTENT_HOME = os.environ.get("CUTNOTE_CONTENT_URL", "https://content.novasagency.com")   # Content OS: where finished videos are planned and posted
MEDIA_EXTS = VIDEO_EXTS + (".mkv", ".avi", ".mp3", ".wav", ".m4a", ".aac", ".png", ".jpg", ".jpeg", ".heic", ".webp", ".gif")


def pid_of(path):
    import hashlib
    return hashlib.sha1(os.path.realpath(path).encode()).hexdigest()[:12]


def hub_load():
    try:
        with open(PROJECTS) as fh:
            d = json.load(fh)
    except (OSError, ValueError):
        d = {}
    d = d if isinstance(d, dict) else {}
    d.setdefault("projects", []); d.setdefault("roots", []); d.setdefault("hidden", [])
    d["stacks"] = [k for k in d.get("stacks") or [] if isinstance(k, dict) and k.get("id") and k.get("name")]
    for k in d["stacks"]:
        k["paths"] = [x for x in k.get("paths") or [] if isinstance(x, str)]
        k["folders"] = [x for x in k.get("folders") or [] if isinstance(x, str)]
    d["loose"] = [x for x in d.get("loose") or [] if isinstance(x, str)]
    return d


def under(path, folder):
    return path == folder or path.startswith(folder.rstrip(os.sep) + os.sep)


def stack_finder(d):
    """path -> the stack it's in: the one it was put in by hand, else the one filling itself from the nearest folder above it."""
    real = os.path.realpath
    byhand = {}
    for k in d["stacks"]:
        for x in k["paths"]:
            byhand.setdefault(real(x), k)
    rules = sorted(((real(f), k) for k in d["stacks"] for f in k["folders"]), key=lambda r: -len(r[0]))
    loose = {real(x) for x in d["loose"]}

    def find(path):
        rp = real(path)
        return byhand.get(rp) or (None if rp in loose else next((k for f, k in rules if rp != f and under(rp, f)), None))
    return find


def stack_parent(d, k):
    """The id of the stack k sits in, or None (also when the saved parent is gone or would make a loop)."""
    ids = {x["id"]: x for x in d["stacks"]}
    first, seen, at = k.get("parent"), {k["id"]}, k.get("parent")
    while at:
        if at in seen or at not in ids:
            return None if at in seen or at == first else first
        seen.add(at)
        at = ids[at].get("parent")
    return first or None


# ---------- stages ----------
# Where a video stands, read from the coloured Finder tag on its folder (macOS): "Editing" or a numbered "3 Editing". The tag is the
# only record, so the Hub always matches Finder. Folders without one simply have no stage.
STAGES = ("Part filmed", "Filmed", "Editing", "Finished", "Scheduled", "Posted")
STAGE_COLOURS = {"Part filmed": 7, "Filmed": 5, "Editing": 3, "Finished": 2, "Scheduled": 6, "Posted": 4}   # Finder's own colour numbers
STAGE_NUMBERS = {"Part filmed": 1, "Filmed": 2, "Editing": 3, "Finished": 4, "Scheduled": 4, "Posted": 5}
STAGE_TAGS = {}   # stage -> how this person writes its tag ("Editing" or "3 Editing"), learned from their folders
TAGS_XATTR = b"com.apple.metadata:_kMDItemUserTags"
_getxattr = None


def raw_finder_tags(path):
    """The tags as Finder stores them ("Name\\ncolour"), or None when they're there but can't be read."""
    global _getxattr
    if sys.platform != "darwin":
        return []
    import ctypes, errno, plistlib
    if _getxattr is None:
        fn = ctypes.CDLL(None, use_errno=True).getxattr
        fn.argtypes = [ctypes.c_char_p, ctypes.c_char_p, ctypes.c_void_p, ctypes.c_size_t, ctypes.c_uint32, ctypes.c_int]
        fn.restype = ctypes.c_ssize_t
        _getxattr = fn
    buf = ctypes.create_string_buffer(8192)
    n = _getxattr(os.fsencode(path), TAGS_XATTR, buf, len(buf), 0, 0)
    if n < 0:
        return [] if ctypes.get_errno() in (getattr(errno, "ENOATTR", 93), errno.ENOENT, errno.ENOTSUP) else None
    if n == 0:
        return []
    try:
        got = plistlib.loads(buf.raw[:n])
    except Exception:
        return None
    return [str(t) for t in got] if isinstance(got, list) else None


def tag_stage(tag):
    """The stage a tag stands for ("3 Editing\\n3" -> "Editing"), or None."""
    name = re.sub(r"^\d+\s+", "", tag.split("\n")[0]).casefold()
    return next((s for s in STAGES if s.casefold() == name), None)


def project_stage(path):
    got = {}
    for t in raw_finder_tags(path) or []:
        s = tag_stage(t)
        if s:
            got[s] = t.split("\n")[0]
    if len(got) != 1:
        return None
    s, name = next(iter(got.items()))
    if s not in STAGE_TAGS or name[:1].isdigit():
        STAGE_TAGS[s] = name
    return s


def set_project_stage(path, stage):
    """Swap the stage tag on a folder for another one (or for none), in the person's own style, keeping every other tag it has."""
    import ctypes, plistlib
    raw = raw_finder_tags(path)
    if raw is None:
        raise OSError("Couldn't read the tags on its folder, so nothing was changed")
    name = stage and (STAGE_TAGS.get(stage) or (f"{STAGE_NUMBERS[stage]} {stage}" if any(t[:1].isdigit() for t in STAGE_TAGS.values()) else stage))
    data = plistlib.dumps(([f"{name}\n{STAGE_COLOURS[stage]}"] if stage else []) + [t for t in raw if not tag_stage(t)], fmt=plistlib.FMT_BINARY)
    fn = ctypes.CDLL(None, use_errno=True).setxattr
    fn.argtypes = [ctypes.c_char_p, ctypes.c_char_p, ctypes.c_char_p, ctypes.c_size_t, ctypes.c_uint32, ctypes.c_int]
    fn.restype = ctypes.c_int
    if fn(os.fsencode(path), TAGS_XATTR, data, len(data), 0, 0) != 0:
        raise OSError(f"Couldn't tag its folder: {os.strerror(ctypes.get_errno())}")


# An executable called on-stage next to settings.json is told about every stage picked in the Hub (on-stage "<folder>" "<stage>"),
# so another list, such as a planner, can follow. It runs in the background, one at a time; what it prints lands in on-stage.log.
STAGE_HOOK = os.path.join(os.path.dirname(SETTINGS), "on-stage")
STAGE_NEWS, STAGE_NEWS_LOCK, STAGE_RUN = {}, threading.Lock(), threading.Lock()
STAGE_WRITE = threading.Lock()   # reading a folder's tags and writing them back is one step


def tell_stage(path, stage):
    if not (os.path.isfile(STAGE_HOOK) and os.access(STAGE_HOOK, os.X_OK)):
        return
    with STAGE_NEWS_LOCK:
        STAGE_NEWS[path] = stage

    def run():
        with STAGE_RUN:
            with STAGE_NEWS_LOCK:
                now = STAGE_NEWS.pop(path, None)   # picked twice in a row: only the last one counts
            if not now:
                return
            try:
                r = subprocess.run([STAGE_HOOK, path, now], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=120)
                said, code = r.stdout.decode("utf-8", "replace").strip(), r.returncode
            except (OSError, subprocess.SubprocessError) as ex:
                said, code = str(ex), -1
            try:
                log = STAGE_HOOK + ".log"
                big = os.path.isfile(log) and os.path.getsize(log) > 200_000
                with open(log, "w" if big else "a", encoding="utf-8") as fh:
                    fh.write(f"{datetime.now().isoformat(timespec='seconds')} {'ok' if code == 0 else 'FAILED'} {said}\n")
            except OSError:
                pass
    threading.Thread(target=run, daemon=True).start()


def stack_put(d, path, sid):
    """Move a project into stack sid (None takes it out of any stack)."""
    rp = os.path.realpath(path)
    d["loose"] = [x for x in d["loose"] if os.path.realpath(x) != rp]
    for k in d["stacks"]:
        k["paths"] = [x for x in k["paths"] if os.path.realpath(x) != rp]
        if k["id"] == sid:
            k["paths"].append(path)


class hub_file_lock:
    """HUB_LOCK for this process plus a lock file, so `review.py --add` and a running server don't overwrite each other."""
    def __enter__(self):
        HUB_LOCK.acquire()
        self.fh = None
        try:
            os.makedirs(os.path.dirname(PROJECTS), exist_ok=True)
            self.fh = open(PROJECTS + ".lock", "a+")
            try:
                import fcntl
                fcntl.flock(self.fh, fcntl.LOCK_EX)
            except ImportError:   # Windows: the in-process lock is what we have
                pass
        except OSError:
            pass
        return self

    def __exit__(self, *a):
        try:
            if self.fh:
                self.fh.close()
        finally:
            HUB_LOCK.release()
        HUB_CHANGES[0] += 1   # a list being built right now is already out of date
        HUB_CACHE.clear()


HUB_CACHE = {}
HUB_CHANGES = [0]


def hub_save(d):
    os.makedirs(os.path.dirname(PROJECTS), exist_ok=True)
    tmp = f"{PROJECTS}.{os.getpid()}.{threading.get_ident()}.tmp"
    with open(tmp, "w") as fh:
        json.dump(d, fh, indent=2)
    os.replace(tmp, PROJECTS)


def private_path(p):
    p = os.path.normpath(p)
    if sys.platform == "darwin" and (p + os.sep).startswith("/private/"):   # macOS's own /private/tmp, /private/var
        p = p[len("/private"):]
    return any(x.casefold() in {n.casefold() for n in PRIVATE_NAMES} for x in os.path.normpath(p).split(os.sep))


def clean_url(u):
    u = str(u or "").strip()
    return u if re.fullmatch(r"https?://[^\s<>\"']{3,500}", u) else None


def hub_add(path, name=None, opened=False, content=None):
    """Remember a project folder (the video folder, not a file inside it). Returns its entry."""
    path = os.path.abspath(path)
    if os.path.isfile(path):
        path = os.path.dirname(path)
    layout, video = find_video(path)
    path = video
    with hub_file_lock():
        d = hub_load()
        rp = os.path.realpath(path)
        e = next((x for x in d["projects"] if os.path.realpath(x.get("path", "")) == rp), None)
        now = datetime.now().isoformat(timespec="seconds")
        if not e:
            e = {"path": path, "name": name or os.path.basename(path), "added": now}
            d["projects"].append(e)
        elif name:
            e["name"] = name
        if opened:
            e["opened"] = now
        if content is not None:
            if content:
                e["content"] = content
            else:
                e.pop("content", None)
        d["hidden"] = [h for h in d["hidden"] if os.path.realpath(h) != rp]
        hub_save(d)
        return dict(e)


def hub_scan_roots(roots, limit=3000, depth=4):
    """Folders under the watched roots that look like video projects (they hold a Project/ folder, or carry a stage tag)."""
    found, tagged = [], []
    for r in roots:
        if not os.path.isdir(r):
            continue
        base_depth = r.rstrip(os.sep).count(os.sep)
        for root, dirs, files in os.walk(r):
            if root != r and os.path.isdir(os.path.join(root, "Project")):
                found.append(root); dirs[:] = []
                if len(found) >= limit:
                    return found
                continue
            if root != r and project_stage(root):
                tagged.append(root)   # a video without a Project/ folder, unless real projects turn up inside it
            if root.count(os.sep) - base_depth >= depth:
                dirs[:] = []
            dirs[:] = [x for x in dirs if not x.startswith(".") and x not in SKIP_DIRS and x not in ("Footage", "Exports", "B-roll", "node_modules")
                       and x.casefold() not in {n.casefold() for n in PRIVATE_NAMES} and not os.path.islink(os.path.join(root, x))]
    above = folders_above(found)
    for t in sorted(set(tagged), key=len, reverse=True):
        if t not in above:
            found.append(t)
            above |= folders_above([t])
    return found


def made_at(path):
    """When a folder was made, for the Hub's Newest sort: unlike the dates it was opened or edited, this never changes."""
    try:
        s = os.stat(path)
    except OSError:
        return None
    t = getattr(s, "st_birthtime", None) or (s.st_ctime if os.name == "nt" else None)   # Linux doesn't say
    return datetime.fromtimestamp(t).isoformat(timespec="seconds") if t else None


def folders_above(paths):
    out = set()
    for p in paths:
        p = os.path.dirname(p)
        while p not in out:
            out.add(p)
            p = os.path.dirname(p)
    return out


def project_info(path):
    """What the Hub card shows: versions, open notes, last change. Cheap: no deep walks of footage."""
    info = {"exists": os.path.isdir(path)}
    if not info["exists"]:
        return info
    layout, video = find_video(path)
    info["layout"] = layout
    notes = None
    if layout == "studio":
        proj = os.path.join(video, "Project")
        try:
            eds = [x for x in sorted(os.listdir(proj)) if x.endswith("Edit")]
        except OSError:
            eds = []
        if eds:
            notes = os.path.join(proj, eds[0], "edit", "review-notes.json")
        exp = os.path.join(video, "Exports")
        try:
            info["versions"] = sum(1 for x in os.listdir(exp) if re.fullmatch(r"V\d+", x) and os.path.isdir(os.path.join(exp, x)))
        except OSError:
            info["versions"] = 0
    else:
        notes = os.path.join(video, "review-notes.json")
        n = 0
        for root, dirs, files in os.walk(video):
            dirs[:] = [x for x in dirs if not x.startswith(".") and x.casefold() not in {k.casefold() for k in PRIVATE_NAMES} and x not in ("review-drawings",)]
            if root.count(os.sep) - video.count(os.sep) >= 2:
                dirs[:] = []
            n += sum(1 for f in files if f.lower().endswith(VIDEO_EXTS))
        info["videos"] = n
    mt = os.path.getmtime(video)
    nd = None
    if notes and os.path.isfile(notes):
        try:
            with open(notes) as fh:
                nd = json.load(fh)
            info["open"] = sum(1 for x in nd.get("notes", []) if x.get("status") != "done")
            info["approved"] = len(nd.get("approved") or {})
            info["edits"] = len(nd.get("edits") or {})
        except (OSError, ValueError):
            pass
        mt = max(mt, os.path.getmtime(notes))
    info["changed"] = datetime.fromtimestamp(mt).isoformat(timespec="seconds")
    try:
        src, at = thumb_source(video, nd)
        info["thumb"] = thumb_key(src, at) if src else None
    except OSError:   # it went while we looked
        info["thumb"] = None
    return info


# ---------- the one video that stands for a project ----------
# Its card's picture, the preview on the card and the version the editor opens all come from the same choice, so they always match:
# the version last picked or edited in the editor, else the first of hub_videos (the newest finished video).
PICKS = os.path.join(os.path.dirname(SETTINGS), "picks")   # one small file per project, named by its id: the version's path


def pick_version(path, rel):
    f = os.path.join(PICKS, pid_of(path))
    try:
        if rel and picked(path) == rel:
            os.utime(f)
            return
        os.makedirs(PICKS, exist_ok=True)
        tmp = f"{f}.{os.getpid()}-{threading.get_ident()}.tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            fh.write(rel)
        os.replace(tmp, f)
    except OSError:
        pass
    HUB_CHANGES[0] += 1


def picked(path):
    """The version last picked or edited here, unless it's gone or a newer finished version (Exports/V2) was made since."""
    f = os.path.join(PICKS, pid_of(path))
    try:
        with open(f, encoding="utf-8") as fh:
            rel = fh.read(2000)
        if not rel or not os.path.isfile(os.path.join(path, rel)):
            return None
        at, exp = os.path.getmtime(f), os.path.join(path, "Exports")
    except (OSError, ValueError):
        return None
    try:
        for v in os.scandir(exp):
            if re.fullmatch(r"(?i)v\d+", v.name) and v.is_dir() and not rel.startswith(os.path.join("Exports", v.name) + os.sep):
                if any(x.name.lower().endswith(VIDEO_EXTS) and not x.name.startswith(".") and x.stat().st_mtime > at for x in os.scandir(v.path)):
                    return None
    except OSError:
        pass
    return rel


def same_cut(code, video):
    """Is this rendered video the finished file of this composition? trial-2.html and versions/v2/index.html are Exports/V2;
    "teaser.html" is "<name> - teaser.mp4"."""
    c, v = code.replace(os.sep, "/").casefold(), video.replace(os.sep, "/").casefold()
    n = re.search(r"(?:/trial-(\d+)\.html|/versions/v(\d+)/[^/]+)$", "/" + c)
    m = re.search(r"/v(\d+)/", "/" + v)
    if n:
        return bool(m) and int(n.group(1) or n.group(2)) == int(m.group(1))
    stem = os.path.splitext(c.rsplit("/", 1)[-1])[0]
    return stem != "index" and re.sub(r"\s*\([^()]*\)$", "", os.path.splitext(v.rsplit("/", 1)[-1])[0]).endswith(stem)


def thumb_source(path, notes=None):
    """(file, seconds) of a project's card picture: the first frame of the video that stands for it (of its cut, once it's been cut),
    else a still image. (None, 0) when there is nothing to show."""
    video = find_video(path)[1]
    vids = hub_videos(video, first=True)
    if vids:
        rel, at = vids[0]["f"], 0.0
        e = ((notes or {}).get("edits") or {}).get(rel.replace("/", os.sep))
        try:
            a = float(e["segments"][0]["in"])
            m = clean_media(e.get("media")).get(str(int(a // CLIP_AT))) if a >= CLIP_AT else None
            if a < CLIP_AT:
                at = max(0.0, a)
            elif m and os.path.isfile(os.path.join(video, m["file"])) and not private_path(os.path.realpath(os.path.join(video, m["file"]))):
                rel, at = m["file"], 0.0 if m.get("img") else a % CLIP_AT
        except (TypeError, ValueError, KeyError, IndexError):
            pass   # not cut: the video from its start
        return os.path.join(video, *rel.split("/")), round(at, 2)
    for d in (os.path.join(video, "Exports"), video):
        for root, dirs, files in os.walk(d):
            dirs[:] = sorted(x for x in dirs if not x.startswith(".") and x.casefold() not in {k.casefold() for k in PRIVATE_NAMES} and x not in ("Drafts", "node_modules"))
            if root.count(os.sep) - d.count(os.sep) >= 2:
                dirs[:] = []
            pics = sorted(f for f in files if f.lower().endswith(STILL_EXTS) and not f.startswith("."))
            if pics:
                return os.path.join(root, pics[0]), 0.0
    return None, 0.0


def thumb_key(src, at):
    import hashlib
    return hashlib.sha1(f"{src}|{os.path.getmtime(src)}|{at}|first".encode()).hexdigest()[:16]


def hub_videos(path, first=False):
    """The videos the Hub can play for a project, the one that stands for it at the top: the version last picked or edited, else the
    newest export or draft, else a video beside the project, else its newest footage. (A plain folder's Drafts come after its videos.) first: only the top one matters, so what the build is
    made of (Project/) isn't looked through unless there's nothing else."""
    layout, path = find_video(path)
    real = os.path.realpath(path)
    skip = {k.casefold() for k in PRIVATE_NAMES} | {"node_modules"}
    pick = picked(path)
    pick = pick and pick.replace(os.sep, "/")
    built = pick and pick.lower().endswith(".html")
    out = []
    for root, dirs, files in os.walk(path):
        parts = [] if root == path else os.path.relpath(root, path).split(os.sep)
        dirs[:] = [] if len(parts) >= 4 else [x for x in dirs if not x.startswith(".") and x.casefold() not in skip and not (first and not parts and x.casefold() == "project")]
        files = [f for f in files if f.lower().endswith(VIDEO_EXTS) and not f.startswith(".")]
        if not files:
            continue
        low = [x.casefold() for x in parts]
        plain = {f.casefold() for f in files}
        newest = {}   # "V2 (music).mp4" beside "V2.mp4" is a copy of it: the plain one goes first, as new as its newest copy
        for f in files:
            full = os.path.join(root, f)
            if os.path.islink(full) and not under(os.path.realpath(full), real):
                continue
            try:
                at = os.stat(full)
            except OSError:
                continue
            if not at.st_size:
                continue
            draft, export = "drafts" in low and low[0] != "project", low[:1] == ["exports"]
            kind = "Draft" if draft else "Export" if export else "Video" if not low else "Footage" if low[0] != "project" else "Project file"
            rel = "/".join(parts + [f])
            # A finished version (Exports, Exports/V2) or a draft goes before a side folder of exports (Shorts), and that before
            # copies made smaller for one platform, a folder deeper.
            rank = 1 if (draft or len(low) <= 1 or re.fullmatch(r"v\d+", low[1])) and len(parts) <= 2 else 2 if len(parts) <= 2 else 3
            rank = {"Video": 4, "Footage": 5, "Project file": 6}[kind] if not (draft or export) else rank
            if layout == "folder":
                rank = 1.5 if kind == "Video" else 2.5 if draft and not export else rank
            if "old" in low:
                rank = 7
            if pick and (rel == pick or (built and rank < 4 and same_cut(pick, rel))):
                rank = 0 if rel == pick else 0.5 + rank / 10
            stem, ext = os.path.splitext(f.casefold())
            of = re.sub(r"\s*\([^()]*\)$", "", stem) + ext
            of = of if of in plain else stem + ext
            newest[of] = max(newest.get(of, 0), at.st_mtime)
            out.append((rank, (newest, of), of != stem + ext, natural(f), {"f": rel, "name": f, "kind": kind, "when": time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(at.st_mtime))}))
    if first and not out:
        return hub_videos(path)[:1]
    out.sort(key=lambda x: (x[0], -x[1][0][x[1][1]], x[2], x[3]))
    return [x[4] for x in out[:1 if first else 60]]


def hub_video(path, rel):
    """A project's video by its place in the folder, or None for anything else."""
    path = os.path.realpath(find_video(path)[1])
    full = os.path.realpath(os.path.join(path, rel))
    ok = rel and full.startswith(path.rstrip(os.sep) + os.sep) and full.lower().endswith(VIDEO_EXTS) and not private_path(full) and os.path.isfile(full)
    return full if ok else None


def flat(jpg):
    """Is this picture one plain colour (a video that fades in from black)?"""
    try:
        px = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-i", jpg, "-vf", "scale=16:16,format=gray", "-f", "rawvideo", "-"], capture_output=True, timeout=20).stdout
    except (OSError, subprocess.TimeoutExpired):
        return False
    return bool(px) and max(px) - min(px) < 18


def hub_thumb(path):
    src, at = thumb_source(path, notes_of(path))
    if not src:
        if os.path.isdir(path):
            NO_PICTURE.add(path)
        return None
    NO_PICTURE.discard(path)
    key = thumb_key(src, at)
    out = os.path.join(THUMBS, key + ".jpg")
    if not os.path.isfile(out) and key not in BAD_THUMBS:
        os.makedirs(THUMBS, exist_ok=True)
        tmp = f"{out}.{os.getpid()}-{threading.get_ident()}.tmp.jpg"
        ran, got = None, False
        with THUMB_JOBS:
            # the first frame; when that's blank (a fade in), one a little later
            for t in (0,) if src.lower().endswith(STILL_EXTS) else (at, at + 1, at + 3):
                if os.path.isfile(out):
                    break   # someone else just made it
                try:
                    ran = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-y", *(["-ss", str(t)] if t else []), "-i", src, "-frames:v", "1",   # (some pictures give nothing when asked to skip to 0)
                                          "-vf", "scale=480:480:force_original_aspect_ratio=increase", "-q:v", "4", tmp + ".new.jpg"], capture_output=True, timeout=30)
                except (OSError, subprocess.TimeoutExpired):
                    ran, got = None, False
                    break
                if ran.returncode >= 0 and os.path.isfile(tmp + ".new.jpg") and os.path.getsize(tmp + ".new.jpg") > 0:
                    blank = flat(tmp + ".new.jpg")
                    if not blank or not got:
                        os.replace(tmp + ".new.jpg", tmp)
                        got = True
                    if not blank:
                        break
                elif got:   # past the end, so the blank one is all there is (but one cut off halfway isn't kept: it's tried again)
                    got = ran.returncode >= 0
                    break
            if got:
                os.replace(tmp, out)
        for x in (tmp, tmp + ".new.jpg"):
            if os.path.isfile(x):
                os.remove(x)
        if not os.path.isfile(out) and ran and ran.returncode > 0 and os.path.isfile(src):   # not when the drive or ffmpeg was away
            BAD_THUMBS.add(key)
    return out if os.path.isfile(out) else None


def notes_of(path):
    """A project's saved notes and edits, or None."""
    layout, video = find_video(path)
    try:
        f = os.path.join(find_edit(video), "edit", "review-notes.json") if layout == "studio" else os.path.join(video, "review-notes.json")
        with open(f) as fh:
            d = json.load(fh)
        return d if isinstance(d, dict) else None
    except (OSError, ValueError, SystemExit):
        return None


IN_A_TAB = "It's open in another tab: go back to the Hub there, or close that tab, and try again"


def open_another():
    """The loaded project's folder is gone: load the one opened before it, so nothing points at a missing folder."""
    ps = [p for p in hub_load()["projects"] if os.path.isdir(p.get("path", ""))]
    for p in sorted(ps, key=lambda p: p.get("opened") or "", reverse=True)[:8]:
        try:
            H.st = State(*find_video(p["path"]))
        except (Exception, SystemExit):
            continue
        H.gen += 1
        return True
    return False


def trash_refusal(path):
    """Why a folder must not go to the Trash from the Hub, or None. Only a single project folder may: never one that
    holds the open project, home, a watched folder, another project, or a Keys/private folder, and never a big tree."""
    rp = os.path.realpath(path)
    home = os.path.realpath(os.path.expanduser("~"))
    under = lambda a, b: a == b or a.startswith(b.rstrip(os.sep) + os.sep)   # a is inside b (or is b)
    d = hub_load()
    if any(s["project"] == pid_of(path) and s["open"] for s in other_servers()):
        return IN_A_TAB
    keep = [k for k in [os.path.realpath(H.st.video)] if k != rp] + [home]   # the loaded project itself may go: no page is editing it + [os.path.realpath(r) for r in d["roots"]]
    keep += [os.path.realpath(p.get("path", "")) for p in d["projects"] if os.path.realpath(p.get("path", "")) != rp]
    if os.path.ismount(rp) or rp.count(os.sep) < 3 or private_path(rp):
        return "Cutnote won't trash that folder"
    if any(under(k, rp) for k in keep if k):
        return "That folder holds other projects or folders the Hub uses: delete it in your file manager if you mean to"
    if rp in {os.path.realpath(os.path.join(home, x)) for x in ("Movies", "Videos", "Desktop", "Documents", "Downloads", "Pictures", "Music")}:
        return "Cutnote won't trash that folder"
    n = 0
    for root, dirs, files in os.walk(rp):
        if any(x.casefold() in {k.casefold() for k in PRIVATE_NAMES} for x in dirs):
            return "That folder holds a Keys or private folder: delete it in your file manager if you mean to"
        dirs[:] = [x for x in dirs if x not in ("node_modules", ".git")]
        n += len(files) + len(dirs)
        if n > 20000:
            return "That folder is too big to trash from here: use your file manager"
    return None


def move_to_trash(path):
    """Send a folder or a file to the system Trash / Recycle Bin (never a permanent delete)."""
    if sys.platform == "darwin":
        if os.path.exists("/usr/bin/trash"):
            r = subprocess.run(["/usr/bin/trash", path], capture_output=True, text=True, timeout=120)
        else:
            r = subprocess.run(["osascript", "-e", f'tell application "Finder" to delete (POSIX file {json.dumps(path)} as alias)'], capture_output=True, text=True, timeout=120)
    elif os.name == "nt":
        ps = ("Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::" + ("DeleteFile(" if os.path.isfile(path) else "DeleteDirectory(") +
              f"'{path.replace(chr(39), chr(39) * 2)}', 'OnlyErrorDialogs', 'SendToRecycleBin')")
        r = subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, text=True, timeout=120)
    else:
        r = subprocess.run(["gio", "trash", path], capture_output=True, text=True, timeout=120)
    if r.returncode != 0 or os.path.exists(path):
        raise RuntimeError((r.stderr or "couldn't move it to the Trash").strip()[:200])


def pick_folder(prompt="Choose a folder"):
    """The system's own folder picker (the browser can't give us a folder's path). None if cancelled or unavailable."""
    try:
        if sys.platform == "darwin":
            r = subprocess.run(["osascript", "-e", f'POSIX path of (choose folder with prompt {json.dumps(prompt)})'], capture_output=True, text=True, timeout=600)
        elif os.name == "nt":
            ps = ("Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; "
                  f"$d.Description = '{prompt}'; if ($d.ShowDialog() -eq 'OK') {{ $d.SelectedPath }}")
            r = subprocess.run(["powershell", "-NoProfile", "-STA", "-Command", ps], capture_output=True, text=True, timeout=600)
        else:
            r = subprocess.run(["zenity", "--file-selection", "--directory", "--title", prompt], capture_output=True, text=True, timeout=600)
    except (OSError, subprocess.TimeoutExpired):
        return None
    p = (r.stdout or "").strip()
    return p.rstrip("/") if r.returncode == 0 and p and os.path.isdir(p) else None


def default_new_in():
    home = os.path.expanduser("~")
    for d in ("Movies", "Videos"):
        if os.path.isdir(os.path.join(home, d)):
            return os.path.join(home, d, "Cutnote")
    return os.path.join(home, "Cutnote")


def clean_name(n):
    n = re.sub(r"\s+", " ", str(n or "")).strip()
    if not n or len(n) > 80 or n.startswith(".") or re.search(r'[/\\:*?"<>|\x00-\x1f]', n) or n.casefold() in {k.casefold() for k in PRIVATE_NAMES}:
        return None
    return n


def hub_list(current, fresh=True):
    """fresh=False reuses a list made in the last few seconds (actions look projects up by id). Only one list is built at a time:
    whoever asked while it was being built waits, then shares the next one."""
    asked = time.time()
    with HUB_BUILD:
        c = HUB_CACHE.get("list")
        if c and c[0] == current and c[3] == HUB_CHANGES[0] and (c[1] >= asked or (not fresh and asked - c[1] < 8)):
            return c[2]
        began, change = time.time(), HUB_CHANGES[0]
        out = _hub_list(current)
        HUB_CACHE["list"] = (current, began, out, change)
        HUB_CACHE["paths"] = {x["id"]: x["path"] for x in out["projects"]}
        try:
            text = json.dumps(dict(out, madeBy=VERSION))
            if text != HUB_CACHE.get("saved"):
                os.makedirs(os.path.dirname(HUB_LAST), exist_ok=True)
                tmp = f"{HUB_LAST}.{os.getpid()}.tmp"
                with open(tmp, "w") as fh:
                    fh.write(text)
                os.replace(tmp, HUB_LAST)
                HUB_CACHE["saved"] = text
        except OSError:
            pass
        return out


def hub_last(current):
    """The last list made, straight away, so the Hub opens full while a fresh one is read from the disk. None if there isn't one."""
    c = HUB_CACHE.get("list")
    out = c[2] if c else None
    if out is None:
        try:
            with open(HUB_LAST) as fh:
                out = json.load(fh)
        except (OSError, ValueError):
            return None
        if not isinstance(out, dict) or out.get("madeBy") != VERSION or not isinstance(out.get("projects"), list):
            return None
    rp = os.path.realpath(current)
    ps = [dict(x, loaded=os.path.realpath(x["path"]) == rp) for x in out["projects"]]
    return dict(out, projects=ps, stale=True) if any(x["loaded"] for x in ps) else None


def hub_warm():
    """Makes the missing card pictures in the background, one at a time and one pass at a time, so scrolling doesn't wait for them."""
    paths = list((HUB_CACHE.get("paths") or {}).values())
    if not WARMING.acquire(blocking=False):
        return

    def run():
        try:
            for path in paths:   # quick: which ones have nothing to show, so stacks pick others for their covers
                try:
                    NO_PICTURE.add(path) if os.path.isdir(path) and not thumb_source(path)[0] else NO_PICTURE.discard(path)
                except OSError:
                    pass
            for path in paths:
                try:
                    if os.path.isdir(path) and path not in NO_PICTURE:
                        hub_thumb(path)
                except Exception:
                    pass
        finally:
            WARMING.release()
    threading.Thread(target=run, daemon=True).start()


def _hub_list(current):
    d = hub_load()
    seen, out = set(), []
    hidden = {os.path.realpath(h) for h in d["hidden"]}
    entries = list(d["projects"])
    listed = {os.path.realpath(e.get("path", "")) for e in entries}
    stack_at = stack_finder(d)
    # a stack's own folders are scanned too: they can sit deeper than a watched folder's scan goes
    scanned = set(hub_scan_roots(d["roots"]) + hub_scan_roots([f for k in d["stacks"] for f in k["folders"]], depth=2))
    above = folders_above(scanned)
    holders = {p for p in scanned if p in above and not os.path.isdir(os.path.join(p, "Project"))}   # tagged folders full of projects
    for p in sorted(scanned - holders):
        rp = os.path.realpath(p)
        if rp not in hidden and rp not in listed:
            entries.append({"path": p, "name": os.path.basename(p), "found": True})
    cur = os.path.realpath(current)
    for e in entries:
        rp = os.path.realpath(e.get("path", ""))
        if rp in seen or not e.get("path"):
            continue
        seen.add(rp)
        x = {"id": pid_of(e["path"]), "path": e["path"], "name": e.get("name") or os.path.basename(e["path"]),
             "folder": os.path.basename(e["path"]), "added": e.get("added"), "opened": e.get("opened"), "found": bool(e.get("found")),
             "loaded": rp == cur, "content": e.get("content")}   # "current" (a page is editing it) is added for each page that asks
        k = stack_at(e["path"])
        x["stack"] = k["id"] if k else None
        x["stage"] = project_stage(e["path"])
        x["made"] = made_at(e["path"]) or e.get("added")
        x.update(project_info(e["path"]))
        x["pic"] = bool(x.get("thumb"))
        out.append(x)
    stacks = [{"id": k["id"], "name": k["name"], "added": k.get("added"), "parent": stack_parent(d, k), "folders": k["folders"],
               "ids": [x["id"] for x in out if x["stack"] == k["id"]]} for k in d["stacks"]]
    return {"projects": out, "stacks": stacks, "stages": list(STAGES), "roots": d["roots"], "newIn": d.get("newIn") or default_new_in(), "platform": sys.platform,
            "contentHome": d.get("contentHome") or CONTENT_HOME}


def hub_name(path):
    rp = os.path.realpath(path)
    e = next((x for x in hub_load()["projects"] if os.path.realpath(x.get("path", "")) == rp), None)
    return (e or {}).get("name") or os.path.basename(path)


def hub_find(pid):
    for x in hub_list(H.st.video, fresh=False)["projects"]:
        if x["id"] == pid:
            return x
    return None


def hub_stack(act, body):
    """Stacks: groups of projects made by hand in the Hub. Deleting a stack keeps its projects (they go back to the grid)."""
    known = {x["id"]: x["path"] for x in hub_list(H.st.video, fresh=False)["projects"]} if act == "stackCreate" else {}
    with hub_file_lock():
        d = hub_load()
        if act == "stackCreate":
            name = clean_name(body.get("name"))
            if not name:
                return 400, {"error": "Use a name without / \\ : * ? \" < > |"}
            if any(k["name"].casefold() == name.casefold() for k in d["stacks"]):
                return 409, {"error": f"There's already a stack called {name}"}
            k = {"id": uuid.uuid4().hex[:10], "name": name, "paths": [], "folders": [], "added": datetime.now().isoformat(timespec="seconds")}
            if any(o["id"] == str(body.get("parent") or "") for o in d["stacks"]):
                k["parent"] = str(body["parent"])
            d["stacks"].append(k)
            for pid in body.get("ids") or []:
                if pid in known:
                    stack_put(d, known[pid], k["id"])
            hub_save(d)
            return 200, {"id": k["id"]}
        k = next((k for k in d["stacks"] if k["id"] == str(body.get("stack") or "")), None)
        if not k:
            return 404, {"error": "That stack isn't there any more"}
        if act == "stackRename":
            name = clean_name(body.get("name"))
            if not name:
                return 400, {"error": "Use a name without / \\ : * ? \" < > |"}
            if any(o is not k and o["name"].casefold() == name.casefold() for o in d["stacks"]):
                return 409, {"error": f"There's already a stack called {name}"}
            k["name"] = name
        elif act == "stackMove":   # into another stack ("" or null: back to the top)
            to = str(body.get("parent") or "") or None
            if to and not any(o["id"] == to for o in d["stacks"]):
                return 404, {"error": "That stack isn't there any more"}
            was, k["parent"] = k.get("parent"), to
            if to and stack_parent(d, k) != to:
                k["parent"] = was
                return 409, {"error": "A stack can't go inside itself"}
        elif act in ("stackFollow", "stackUnfollow"):   # fill it from a folder on disk, or stop
            path = os.path.abspath(os.path.expanduser(str(body.get("path") or "")))
            if act == "stackFollow" and (not body.get("path") or not os.path.isdir(path) or private_path(path) or private_path(os.path.realpath(path))):
                return 400, {"error": "That folder doesn't exist"}
            rp = os.path.realpath(path)
            for o in d["stacks"]:   # one folder fills one stack
                if act == "stackFollow" or o is k:
                    o["folders"] = [f for f in o["folders"] if os.path.realpath(f) != rp]
            if act == "stackFollow":
                k["folders"].append(path)
                if not any(under(rp, os.path.realpath(r)) for r in d["roots"]):
                    d["roots"].append(path)   # watch it, so new projects there show up
        else:
            up = stack_parent(d, k)
            for o in d["stacks"]:   # the stacks inside it move up one
                if o.get("parent") == k["id"]:
                    o["parent"] = up
            d["stacks"] = [o for o in d["stacks"] if o is not k]
        hub_save(d)
        return 200, {"ok": True}


# A server shows one project, so a project opened in its own browser tab gets its own server on the next free port.
# Every running server leaves its port number in this folder, so they can ask each other what is open.
OPEN_DIR = os.path.join(os.path.dirname(SETTINGS), "open")
TABS_LOCK = threading.Lock()
TAB_IDLE = 12 * 60   # minutes awake without a request (its tab was closed) before such a server ends itself
PAGE_GONE = 150   # seconds without a page asking: a page asks every 3 seconds, or about once a minute in a background tab


class Server(ThreadingHTTPServer):
    allow_reuse_address = os.name != "nt"   # on Windows that would let two servers share one port


def other_servers():
    """What the other running Cutnotes on this computer show: [{port, project, version, idle}]."""
    import http.client
    out = []
    try:
        ports = [int(x) for x in os.listdir(OPEN_DIR) if x.isdigit()]
    except OSError:
        return out
    for port in ports:
        if port == H.port:
            continue
        c = http.client.HTTPConnection("127.0.0.1", port, timeout=2)   # straight there, never through a proxy
        try:
            c.request("GET", "/api/version", headers={"X-Cutnote-Ask": "1"})
            d = json.loads(c.getresponse().read(10_000))
            out.append({"port": port, "project": d["project"], "version": d["version"], "idle": float(d["idle"]),
                        "open": bool(d.get("open", float(d["idle"]) < PAGE_GONE))})   # older versions don't say
        except ConnectionRefusedError:   # it has ended
            try:
                os.remove(os.path.join(OPEN_DIR, str(port)))
            except OSError:
                pass
        except (OSError, ValueError, KeyError, TypeError, http.client.HTTPException):
            pass
        finally:
            c.close()
    return out


def tab_port(pid, path):
    """The port of a server showing this project: this one, one already running for it, or a new one."""
    if pid == pid_of(H.st.video):
        return H.port
    with TABS_LOCK:
        for s in other_servers():
            if s["project"] == pid and s["version"] == VERSION:
                return s["port"]
        fd, log = tempfile.mkstemp(prefix="cutnote-tab-")
        try:
            with os.fdopen(fd, "wb") as out:
                proc = subprocess.Popen([sys.executable, "-u", os.path.abspath(__file__), path, "--port", str(H.port + 1), "--no-open", "--tab"],
                                        stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.STDOUT, start_new_session=True,
                                        env=dict(os.environ, PYTHONIOENCODING="utf-8"))   # names in any language, on Windows too
            until = time.time() + 20
            while time.time() < until:
                with open(log, encoding="utf-8", errors="replace") as fh:
                    text = fh.read()
                m = re.search(r"^\s*http://localhost:(\d+)/", text, re.M)
                if m:
                    return int(m.group(1))
                if proc.poll() is not None:
                    raise RuntimeError((text.strip().splitlines() or ["Couldn't open it"])[-1][:200])
                time.sleep(.03)
            proc.kill()
            raise RuntimeError("It took too long to open")
        finally:
            try:
                os.remove(log)
            except OSError:
                pass   # Windows keeps it while the server runs


def tab_watch():
    """A tab's own server: ends itself long after its tab was closed, and moves to a new version with the main one."""
    idle, seen, newer = 0, H.last, 0
    while idle < TAB_IDLE * 6:   # counted in steps, not by the clock, so a night asleep doesn't end it
        time.sleep(10)
        idle, seen = (idle + 1, seen) if H.last == seen and not exporting() else (0, H.last)
        try:
            with open(os.path.abspath(__file__), encoding="utf-8") as f:
                m = re.search(r'^VERSION = "([0-9.]+)"', f.read(), re.M)
            newer = newer + 1 if m and m.group(1) != VERSION else 0
        except OSError:
            newer = 0
        if newer > 1:   # twice in a row, so every file of the update is in place
            with LOCK:   # no export can start in between; one that is running finishes first
                if not exporting():
                    restart()
    H.srv.shutdown()


def clip_uses(root, rel):
    """Who plays this file: {"edits": the versions whose timeline has it, "builds": the compositions made with it}."""
    out = {"edits": [], "builds": []}
    for comp, e in ((notes_of(root) or {}).get("edits") or {}).items():
        if not isinstance(e, dict):
            continue
        ns = {k for k, m in clean_media(e.get("media")).items() if m["file"] == rel}
        segs = [x for x in e.get("segments") or [] if isinstance(x, dict) and isinstance(x.get("in"), (int, float))]
        if any(str(int(x["in"] // CLIP_AT)) in ns for x in segs) or any(isinstance(x, dict) and x.get("kind") == "clip" and x.get("file") == rel for x in e.get("sfx") or []):
            out["edits"].append(re.sub(r"^(Video|Render): ", "", str(e.get("label") or comp)))
    name = rel.split("/")[-1]
    names = {name, quote(name), html.escape(name)}
    if find_video(root)[0] == "studio":
        proj = os.path.join(root, "Project")
        for at, dirs, files in os.walk(proj):
            dirs[:] = [] if at.count(os.sep) - proj.count(os.sep) >= 3 else [d for d in dirs if d not in SKIP_DIRS and not d.startswith(".") and d.casefold() not in {n.casefold() for n in PRIVATE_NAMES}]
            for f in files:
                if f.endswith(".html"):
                    try:
                        with open(os.path.join(at, f), encoding="utf-8", errors="replace") as fh:
                            text = fh.read(2_000_000)
                    except OSError:
                        continue
                    if any(n in text for n in names):
                        out["builds"].append(os.path.relpath(os.path.join(at, f), proj))
    out["builds"] = out["builds"][:20]
    return out


def on_disk(path):
    """Wait until a file or folder is really written to its drive, not only on its way there."""
    try:
        fd = os.open(path, os.O_RDONLY if os.name != "nt" else os.O_RDWR)
    except OSError:
        if os.path.isdir(path):   # Windows can't open folders
            return
        raise
    try:
        if sys.platform == "darwin":
            import fcntl
            try:
                fcntl.fcntl(fd, fcntl.F_FULLFSYNC)
                return
            except OSError:
                pass   # not every drive can: the plain way
        try:
            os.fsync(fd)
        except OSError:
            if not os.path.isdir(path):
                raise
    finally:
        os.close(fd)


def same_bytes(a, b):
    with open(a, "rb") as x, open(b, "rb") as y:
        while True:
            p, q = x.read(1 << 22), y.read(1 << 22)
            if p != q:
                return False
            if not p:
                return True


def move_file(src, folder):
    """Move a file into a folder under its own name (a taken name gets a number), never over another file. Returns its new path."""
    stem, ext = os.path.splitext(os.path.basename(src))
    os.makedirs(folder, exist_ok=True)
    out, k = os.path.join(folder, stem + ext), 2
    while True:   # hold the name with an empty file, so nothing else can take it
        try:
            os.close(os.open(out, os.O_CREAT | os.O_EXCL | os.O_WRONLY))
            break
        except FileExistsError:
            out = os.path.join(folder, f"{stem} {k}{ext}"); k += 1
    part = os.path.join(folder, f".cutnote-{uuid.uuid4().hex[:8]}.part")
    try:
        if os.stat(src).st_dev == os.stat(folder).st_dev:
            os.replace(src, out)
            return out
        size = os.path.getsize(src)   # another drive: a whole copy first, and only then the original goes
        if size > shutil.disk_usage(folder).free - 200 * 1024 * 1024:
            raise OSError("not enough space on that drive")
        was = os.stat(src)
        shutil.copy2(src, part)
        on_disk(part)
        now = os.stat(src)
        if (now.st_size, now.st_mtime_ns) != (was.st_size, was.st_mtime_ns) or not same_bytes(src, part):
            raise OSError("the copy didn't match, so it stayed where it was")
        os.replace(part, out)
        on_disk(folder)
    except BaseException:
        for f in (part, out):
            try:
                if os.path.exists(f) and (f == part or os.path.getsize(f) == 0):
                    os.remove(f)
            except OSError:
                pass
        raise
    try:
        os.remove(src)
    except OSError as ex:
        raise OSError(f"it was copied, but the original couldn't be taken away: {ex.strerror or ex}")
    return out


def clip_action(body):
    """Right-click on a video or picture: show it in the file manager, move it to another project, or send it to the Trash."""
    do, pid, rel = body.get("do"), str(body.get("id") or ""), clip_rel(body.get("file"))
    path = H.st.video if pid == pid_of(H.st.video) else (hub_find(pid) or {}).get("path")
    if not path or not os.path.isdir(path):
        return 404, {"error": "That project's folder isn't there any more"}
    layout, root = find_video(path)
    real = os.path.realpath(root)
    here = os.path.join(root, *rel.split("/")) if rel else ""
    full = os.path.realpath(here) if rel else ""
    if rel and do in ("trash", "move") and os.path.islink(here) and under(os.path.realpath(os.path.dirname(here)), real):
        return 409, {"error": "That's a link to a file kept somewhere else: change it in your file manager"}
    # (the folder itself may sit anywhere the person opened it; inside it, nothing private)
    if not rel or not under(full, real) or not os.path.isfile(full) or {x.casefold() for x in os.path.relpath(full, real).split(os.sep) + rel.split("/")} & {n.casefold() for n in PRIVATE_NAMES}:
        return 404, {"error": "That file isn't in this project any more"}
    if do == "uses":
        return 200, clip_uses(root, rel)
    if do == "reveal":
        cmd = ["open", "-R", here] if sys.platform == "darwin" else ["explorer", "/select,", os.path.normpath(here)] if os.name == "nt" else ["xdg-open", os.path.dirname(here)]
        subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return 200, {"ok": True}
    if do not in ("trash", "move"):
        return 400, {"error": "unknown action"}
    if full != os.path.join(real, *rel.split("/")):
        return 409, {"error": "That's a link to a file kept somewhere else: change it in your file manager"}
    if layout == "studio" and rel.split("/")[0].casefold() == "project":
        return 409, {"error": "That file is part of the built video, so it stays in Project"}
    if exporting():
        return 409, {"error": "A video is exporting: wait for that to finish and try again"}
    try:
        if do == "trash":
            move_to_trash(full)
            return 200, {"ok": True}
        x = hub_find(str(body.get("to") or ""))
        if not x or not x.get("exists"):
            return 404, {"error": "That project's folder isn't there any more"}
        to = find_video(x["path"])[1]
        if os.path.realpath(to) == real:
            return 409, {"error": "It's already in that project"}
        parts = rel.split("/")   # an export stays an export (same folder), anything else becomes footage
        folder = os.path.join(to, *parts[:-1]) if parts[0].casefold() in ("exports", "drafts") else os.path.join(to, "Footage")
        rf = os.path.realpath(folder)
        if not under(rf, os.path.realpath(to)) or {p.casefold() for p in os.path.relpath(rf, os.path.realpath(to)).split(os.sep)} & {n.casefold() for n in PRIVATE_NAMES}:
            return 409, {"error": "That project's folder is a link to somewhere else"}
        new = move_file(full, rf)
        return 200, {"ok": True, "file": os.path.relpath(new, os.path.realpath(to)).replace(os.sep, "/"), "name": x["name"]}
    except Exception as ex:
        return 500, {"error": f"Couldn't {'move' if do == 'move' else 'delete'} it: {getattr(ex, 'strerror', None) or ex}"[:240]}
    finally:
        H.st.sig = None
        HUB_CHANGES[0] += 1


def hub_action(body):
    act = body.get("action")
    if act == "clip":
        return clip_action(body)
    if act == "pick":
        p = pick_folder("Choose a folder of projects" if body.get("prompt") == "roots" else "Choose where new projects go")
        return 200, {"path": p}
    if act in ("addRoot", "removeRoot"):
        path = os.path.abspath(os.path.expanduser(str(body.get("path") or "")))
        if act == "addRoot" and (not os.path.isdir(path) or private_path(path) or private_path(os.path.realpath(path))):
            return 400, {"error": "That folder doesn't exist"}
        with hub_file_lock():
            d = hub_load()
            d["roots"] = [r for r in d["roots"] if os.path.realpath(r) != os.path.realpath(path)] + ([path] if act == "addRoot" else [])
            hub_save(d)
        return 200, {"ok": True}
    if act == "newIn":
        path = os.path.abspath(os.path.expanduser(str(body.get("path") or "")))
        if private_path(path):
            return 400, {"error": "Pick another folder"}
        with hub_file_lock():
            d = hub_load(); d["newIn"] = path; hub_save(d)
        return 200, {"ok": True}
    if act == "addPath":
        path = os.path.abspath(os.path.expanduser(str(body.get("path") or "")))
        if not os.path.isdir(path) or private_path(path):
            return 400, {"error": "That folder doesn't exist"}
        e = hub_add(path)
        return 200, {"id": pid_of(e["path"])}
    if act == "create":
        name = clean_name(body.get("name"))
        if not name:
            return 400, {"error": "Use a name without / \\ : * ? \" < > |"}
        where = os.path.abspath(os.path.expanduser(str(body.get("where") or "") or (hub_load().get("newIn") or default_new_in())))
        if private_path(where):
            return 400, {"error": "Pick another place for it"}
        if find_video(where)[0] == "studio":
            return 409, {"error": "That place is inside another project: pick a folder outside it"}
        path = os.path.join(where, name)
        if os.path.exists(path):
            return 409, {"error": f"There's already a folder called {name} there"}
        try:
            os.makedirs(os.path.join(path, "Footage"))
            os.makedirs(os.path.join(path, "Exports"))
        except OSError as ex:
            return 409, {"error": f"Couldn't make the folder: {ex.strerror or ex}"}
        with hub_file_lock():
            d = hub_load(); d["newIn"] = where; hub_save(d)
        e = hub_add(path, name=name)
        return 200, {"id": pid_of(e["path"]), "path": e["path"]}
    if act in ("stackCreate", "stackRename", "stackDelete", "stackMove", "stackFollow", "stackUnfollow"):
        return hub_stack(act, body)
    pid = str(body.get("id") or "")
    x = hub_find(pid)
    if not x:
        return 404, {"error": "That project isn't in the Hub any more"}
    if act == "open":
        if not x["exists"]:
            return 409, {"error": "Its folder is missing (is the drive connected?)"}
        try:
            st = State(*find_video(x["path"]))
        except SystemExit as ex:
            return 409, {"error": str(ex) or "Couldn't open it"}
        except Exception as ex:
            return 409, {"error": (str(ex) or ex.__class__.__name__)[:200]}
        H.st = st
        H.gen += 1
        hub_add(x["path"], opened=True)
        return 200, {"ok": True}
    if act == "tab":
        if not x["exists"]:
            return 409, {"error": "Its folder is missing (is the drive connected?)"}
        try:
            return 200, {"port": tab_port(pid_of(x["path"]), x["path"])}
        except (OSError, RuntimeError) as ex:
            return 409, {"error": str(ex) or "Couldn't open it"}
    if act == "stage":   # move it to another stage: the Finder tag on its folder is the record
        stage = body.get("stage")   # "" takes the stage off
        if stage != "" and stage not in STAGES:
            return 400, {"error": "That isn't a stage"}
        if sys.platform != "darwin":
            return 409, {"error": "Stages are Finder tags, so they need a Mac"}
        if not x["exists"]:
            return 409, {"error": "Its folder is missing (is the drive connected?)"}
        try:
            with STAGE_WRITE:
                set_project_stage(x["path"], stage)
        except OSError as ex:
            return 409, {"error": str(ex)}
        HUB_CHANGES[0] += 1
        tell_stage(x["path"], stage or "No stage")
        return 200, {"ok": True}
    if act == "content":   # link this project to its page in Content OS (empty removes the link)
        u = str(body.get("url") or "").strip()
        if u and not clean_url(u):
            return 400, {"error": "Paste a link that starts with https://"}
        hub_add(x["path"], content=clean_url(u) or "")
        return 200, {"ok": True}
    if act == "stack":   # move this project into a stack ("" or null takes it out)
        sid = str(body.get("stack") or "") or None
        with hub_file_lock():
            d = hub_load()
            if sid and not any(k["id"] == sid for k in d["stacks"]):
                return 404, {"error": "That stack isn't there any more"}
            stack_put(d, x["path"], sid)
            if not sid and stack_finder(d)(x["path"]):   # its folder would put it straight back
                d["loose"].append(x["path"])
            hub_save(d)
        return 200, {"ok": True}
    if act == "rename":
        name = clean_name(body.get("name"))
        if not name:
            return 400, {"error": "Use a name without / \\ : * ? \" < > |"}
        hub_add(x["path"], name=name)
        return 200, {"ok": True}
    if act in ("remove", "trash"):
        swap = act == "trash" and os.path.realpath(x["path"]) == os.path.realpath(H.st.video)
        if act == "trash":
            if swap and H.editing(str(body.get("page") or "")):
                return 409, {"error": IN_A_TAB}
            if swap and exporting():
                return 409, {"error": "It's still exporting: wait for that to finish and try again"}
            why = trash_refusal(x["path"])
            if why:
                return 409, {"error": why}
            try:
                move_to_trash(os.path.realpath(x["path"]))
            except Exception as ex:
                return 500, {"error": str(ex)}
        with hub_file_lock():
            d = hub_load()
            rp = os.path.realpath(x["path"])
            d["projects"] = [p for p in d["projects"] if os.path.realpath(p.get("path", "")) != rp]
            stack_put(d, x["path"], None)
            if act == "remove":   # so a watched folder doesn't bring it straight back
                d["hidden"] = sorted(set(d["hidden"]) | {x["path"]})
            hub_save(d)
        if swap and open_another():
            return 200, {"ok": True, "boot": f"{BOOT}/{H.gen}"}
        return 200, {"ok": True}
    if act == "reveal":
        if x["exists"]:
            cmd = ["open", "-R", x["path"]] if sys.platform == "darwin" else ["explorer", x["path"]] if os.name == "nt" else ["xdg-open", x["path"]]
            subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return 200, {"ok": True}
    return 400, {"error": "unknown action"}


def vtuple(v):
    return tuple(int(x) for x in re.findall(r"\d+", str(v))[:3]) or (0,)


def load_settings():
    try:
        with open(SETTINGS) as fh:
            d = json.load(fh)
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def save_settings(d):
    os.makedirs(os.path.dirname(SETTINGS), exist_ok=True)
    tmp = SETTINGS + ".tmp"
    with open(tmp, "w") as fh:
        json.dump(d, fh, indent=2)
    os.replace(tmp, SETTINGS)


def git(*args, timeout=60):
    return subprocess.run(["git", "-C", HERE, *args], capture_output=True, text=True, timeout=timeout)


class Updater:
    """Checks version.json on GitHub every few hours. 'Update now' (or auto-update) pulls the install's git checkout
    (fast-forward only), or for any other copy downloads the app files, then restarts the server on the same port;
    the page then reloads itself."""

    def __init__(self):
        self.latest, self.notes, self.date, self.error, self.checked = None, [], None, None, 0
        self.state = "idle"   # idle | checking | updating | restarting
        self.lock = threading.Lock()

    def route(self):
        """How this copy updates: "git" for its own clone of the Cutnote repo (fast-forward pull), "files" for a copy
        that isn't its own clone (a plain folder, or a copy kept inside another repo): the app files are downloaded
        from GitHub and replaced in place."""
        try:
            top = git("rev-parse", "--show-toplevel", timeout=10)
        except (OSError, subprocess.SubprocessError):
            top = None
        if top is None or (top.returncode != 0 and os.path.isdir(os.path.join(HERE, ".git"))):
            return "unknown"   # git didn't answer: never treat a real clone as a plain folder
        if top.returncode == 0 and os.path.realpath(top.stdout.strip()) == os.path.realpath(HERE):
            return "git"
        return "files"

    def install(self):
        """Can this copy update itself? A clean git clone of the Cutnote repo, or any other copy whose folder we can
        write and whose app files have no unsaved changes in an enclosing repo."""
        r = self.route()
        if r == "unknown":
            return False, "git didn't answer, so Cutnote won't update itself right now. Try again in a moment."
        if r == "files":
            if not os.access(HERE, os.W_OK):
                return False, "Cutnote can't write to its own folder, so it can't update itself here."
            try:   # a copy kept inside another repo: don't overwrite edits that repo hasn't saved yet
                st = git("status", "--porcelain", "--untracked-files=no", "--", ".", timeout=20)
                if st.returncode == 0 and st.stdout.strip():
                    return False, "This copy has unsaved changes in the project that holds it, so it won't be overwritten. Commit or discard them, then update."
            except (OSError, subprocess.SubprocessError):
                pass
            return True, ""
        try:
            url = git("remote", "get-url", "origin", timeout=10).stdout.strip()
            if REPO.lower() not in url.lower():
                return False, "This copy doesn't come from the Cutnote repo."
            if git("status", "--porcelain", "--untracked-files=no", timeout=20).stdout.strip():
                return False, "This copy has local changes, so it won't be overwritten. Commit or discard them, then update."
            return True, ""
        except (OSError, subprocess.SubprocessError):
            return False, "git isn't available, so Cutnote can't update itself here."

    def check(self, force=False):
        if not force and time.time() - self.checked < CHECK_EVERY:
            return
        import urllib.request
        self.state = "checking"
        try:
            req = urllib.request.Request(UPDATE_URL, headers={"User-Agent": f"Cutnote/{VERSION}", "Cache-Control": "no-cache"})
            with urllib.request.urlopen(req, timeout=8) as r:
                d = json.loads(r.read(200_000).decode("utf-8"))
            self.latest = str(d.get("version") or "") or None
            self.notes = [str(x)[:300] for x in (d.get("notes") or [])][:20]
            self.date = str(d.get("date") or "")[:20] or None
            self.error = None
        except Exception as ex:   # offline, GitHub down, bad JSON: try again later, never break the player
            self.error = (str(ex) or ex.__class__.__name__)[:160]
        self.checked = time.time()
        self.state = "idle"

    def available(self):
        return bool(self.latest) and vtuple(self.latest) > vtuple(VERSION)

    def status(self):
        can, why = self.install()
        return {"current": VERSION, "latest": self.latest, "available": self.available(), "notes": self.notes,
                "date": self.date, "auto": bool(load_settings().get("autoUpdate")), "can": can, "reason": why,
                "checked": self.checked, "error": self.error, "state": self.state, "repo": f"https://github.com/{REPO}"}

    def apply(self):
        with self.lock:
            if self.state in ("updating", "restarting"):
                return False, "Already updating"
            with LOCK:   # an export either started before this, or waits for the update
                if exporting():
                    return False, "An export is running: update when it has finished"
                before, self.state = self.state, "updating"
            can, why = self.install()
            if not can:
                self.state = before
                return False, why
            if self.route() == "files":
                try:
                    update_files()
                except Exception as ex:   # download, check or write failed: update_files put back anything it had replaced
                    self.state = "idle"
                    return False, ("Update failed: " + (str(ex) or ex.__class__.__name__))[:200]
                self.state = "restarting"
                threading.Timer(0.6, restart).start()
                return True, ""
            try:
                r = git("pull", "--ff-only", "--quiet", timeout=120)
                if r.returncode != 0:
                    self.state = "idle"
                    return False, (r.stderr.strip() or "git pull failed")[:200]
            except (OSError, subprocess.SubprocessError) as ex:
                self.state = "idle"
                return False, str(ex)[:200]
            self.state = "restarting"
            threading.Timer(0.6, restart).start()
            return True, ""

    def loop(self):
        time.sleep(3)
        while True:
            self.check()
            if self.available() and load_settings().get("autoUpdate") and self.install()[0]:
                ok, why = self.apply()
                print(f"  auto-update to {self.latest}: {'restarting' if ok else why}")
            time.sleep(600)


APP_FILE = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]*\.(py|html|js|json)")


def update_files():
    """Replace this copy's app files (top-level .py/.html/.js/.json, plus library/ when it lives in this folder) with
    the ones on GitHub's main branch. Everything is downloaded and checked first; files are only ever added or
    replaced, never deleted."""
    import io, tarfile, urllib.request
    ref = "refs/heads/main"
    try:   # the archive of main can lag a minute or two behind a release; the exact commit's archive never does
        q = urllib.request.Request(f"https://api.github.com/repos/{REPO}/commits/main",
                                   headers={"User-Agent": f"Cutnote/{VERSION}", "Accept": "application/vnd.github.sha"})
        with urllib.request.urlopen(q, timeout=15) as r:
            sha = r.read(100).decode("ascii", "ignore").strip()
        if re.fullmatch(r"[0-9a-f]{40}", sha):
            ref = sha
    except Exception:
        pass
    req = urllib.request.Request(f"https://codeload.github.com/{REPO}/tar.gz/{ref}", headers={"User-Agent": f"Cutnote/{VERSION}"})
    with urllib.request.urlopen(req, timeout=60) as r:
        blob = r.read(80_000_000 + 1)
    if len(blob) > 80_000_000:
        raise ValueError("the download is too large")
    lib_here = os.path.isdir(os.path.join(HERE, "library")) and os.path.realpath(LIB).startswith(os.path.realpath(HERE) + os.sep)
    files = {}
    with tarfile.open(fileobj=io.BytesIO(blob), mode="r:gz") as tf:
        for m in tf.getmembers():
            parts = m.name.split("/")[1:]   # drop the archive's top folder
            if not m.isfile() or not parts or any(p in ("", ".", "..") or p.startswith(".") for p in parts):
                continue
            if (len(parts) == 1 and APP_FILE.fullmatch(parts[0])) or (lib_here and parts[0] == "library" and len(parts) > 1):
                files["/".join(parts)] = tf.extractfile(m).read()
    if "review.py" not in files or "review.html" not in files or "version.json" not in files:
        raise ValueError("the download doesn't look like Cutnote")
    compile(files["review.py"], "review.py", "exec")   # never install a server that won't start
    new = str(json.loads(files["version.json"].decode("utf-8")).get("version") or "")
    m = re.search(rb'^VERSION = "([0-9.]+)"', files["review.py"], re.M)
    if not new or not m or m.group(1).decode() != new or vtuple(new) <= vtuple(VERSION):
        raise ValueError(f"GitHub's copy isn't a newer release yet ({new or '?'}); try again in a few minutes")
    # library files that are already here may have been customised: only add new ones
    files = {k: v for k, v in files.items() if not (k.startswith("library/") and os.path.exists(os.path.join(HERE, *k.split("/"))))}
    # 1) write every new file next to its target; 2) swap them all in; any failure puts the old files back
    staged, old, done = [], {}, []
    try:
        for rel, data in files.items():
            dst = os.path.join(HERE, *rel.split("/"))
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            with open(dst + ".cutnote-update", "wb") as f:
                f.write(data)
            staged.append(dst)
            if os.path.isfile(dst):
                with open(dst, "rb") as f:
                    old[dst] = f.read()
        for dst in staged:
            os.replace(dst + ".cutnote-update", dst)
            done.append(dst)
    except Exception:
        for dst in done:
            try:
                if dst in old:
                    with open(dst, "wb") as f:
                        f.write(old[dst])
                else:
                    os.remove(dst)
            except OSError:
                pass
        raise
    finally:
        for dst in staged:
            try:
                os.remove(dst + ".cutnote-update")
            except OSError:
                pass
    return sorted(files)


def restart():
    """Run the (updated) review.py again in this process, same project and port, without opening another tab."""
    if not os.path.isdir(H.st.video) and not open_another():
        return   # nothing to come back to: stay as we are
    folder = H.st.video if H.gen else H.args.folder   # the Hub may have opened another project since it started
    args = [sys.argv[0], folder, "--port", str(H.port), "--host", H.args.host, "--no-open"] + (["--tab"] if H.args.tab else [])
    sys.stdout.flush()
    try:
        if H.srv:
            H.srv.server_close()
    except OSError:
        pass
    if os.name == "nt":   # execv there splits folder names at their spaces
        subprocess.Popen([sys.executable] + args)
        os._exit(0)
    os.execv(sys.executable, [sys.executable] + args)


UPD = Updater()


def doctor():
    """`cutnote --doctor`: is everything Cutnote uses installed? Exit 1 if something required is missing."""
    def ver(cmd, pat=r"(\d+\.\d+(?:\.\d+)?)"):
        try:
            r = subprocess.run(cmd, capture_output=True, text=True, timeout=20)
            m = re.search(pat, (r.stdout or "") + (r.stderr or ""))
            return m.group(1) if r.returncode == 0 and m else None
        except (OSError, subprocess.SubprocessError):
            return None
    node = ver(["node", "--version"])
    rows = [
        ("Python", ".".join(map(str, sys.version_info[:3])), True, sys.version_info >= (3, 8), "3.8 or newer"),
        ("git", ver(["git", "--version"]), False, None, "updates"),
        ("ffmpeg", ver(["ffmpeg", "-version"]), False, None, "filmstrip, waveform, Export cut"),
        ("ffprobe", ver(["ffprobe", "-version"]), False, None, "reading video files"),
        ("Node.js", node, False, bool(node) and vtuple(node) >= (18,), "18+ for HyperFrames compositions"),
        ("HyperFrames player", "found" if find_hf_dist() else None, False, None, "run: npx hyperframes --version"),
        ("Component library", f"{len(glob.glob(os.path.join(LIB, 'components', '*', 'component.js')))} components" if os.path.isdir(LIB) else None, False, None, "the Library and Captions tabs"),
    ]
    bad = False
    print(f"Cutnote {VERSION} ({HERE})")
    for name, v, required, ok, what in rows:
        good = bool(v) and (ok is None or ok)
        mark = "ok " if good else ("!! " if required else "-- ")
        print(f"  {mark} {name:<19} {v or 'missing':<14} {what}")
        bad |= required and not good
    if not bad:
        print("Ready." if all(bool(r[1]) for r in rows) else "Ready (lines marked -- are optional extras).")
    return 1 if bad else 0


def main():
    if len(sys.argv) == 4 and sys.argv[1] == "--gate":
        sys.exit(gate(sys.argv[2], sys.argv[3]))
    if len(sys.argv) == 4 and sys.argv[1] == "--speed":
        print(f"{speed_of(sys.argv[2], sys.argv[3]):g}")
        sys.exit(0)
    if len(sys.argv) == 2 and sys.argv[1] == "--doctor":
        sys.exit(doctor())
    if len(sys.argv) >= 3 and sys.argv[1] == "--add":   # remember a project in the Cutnote Hub (for scripts and AI agents)
        if not os.path.isdir(sys.argv[2]) or sys.argv[2].startswith("--"):
            sys.exit(f"No such folder: {sys.argv[2]}")
        args = sys.argv[2:]
        link = None
        if "--content" in args:   # review.py --add <folder> [name] --content <Content OS link>
            k = args.index("--content"); link = clean_url(args[k + 1] if k + 1 < len(args) else ""); del args[k:k + 2]
        e = hub_add(args[0], name=args[1] if len(args) > 1 else None, content=link)
        print(f"Added to the Cutnote Hub: {e['name']} ({e['path']})")
        sys.exit(0)
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("folder", nargs="?", default=".")
    ap.add_argument("--port", type=int, default=4790)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--version", action="version", version=f"review {VERSION}")
    ap.add_argument("--no-open", action="store_true")
    ap.add_argument("--tab", action="store_true", help=argparse.SUPPRESS)   # started by the Hub for one browser tab
    a = ap.parse_args()
    st = State(*find_video(a.folder))
    H.st, H.args = st, a
    H.gen = 0
    H.pages["start"] = (time.time() - PAGE_GONE + 15, False)   # its own page is still on the way
    try:
        hub_add(st.video, opened=True)
    except OSError:
        pass
    srv = None
    for port in range(a.port, a.port + 60):
        try:
            srv = Server((a.host, port), H)
            break
        except OSError:
            continue
    if not srv:
        sys.exit("No free port")
    url = f"http://{'localhost' if a.host == '127.0.0.1' else a.host}:{srv.server_address[1]}/"
    if a.host not in ("127.0.0.1", "localhost", "::1"):
        print(f"  warning: listening on {a.host}: anyone who can reach this address can read the folder's videos and notes")
    print(f"Review: {os.path.basename(st.video)} ({st.layout} layout)\n  {url}\n  notes -> {st.notes_md}")
    if not st.hf:
        print("  warning: HyperFrames player not found; run `npx hyperframes --version` once")
    H.srv, H.port = srv, srv.server_address[1]
    H.local = a.host in ("127.0.0.1", "localhost", "::1")
    if a.tab:
        threading.Thread(target=tab_watch, daemon=False).start()
    elif os.environ.get("CUTNOTE_NO_UPDATE_CHECK") != "1":   # the main server keeps the files up to date
        threading.Thread(target=UPD.loop, daemon=True).start()
    if not a.no_open:
        threading.Timer(0.5, lambda: webbrowser.open(url)).start()
    mark = os.path.join(OPEN_DIR, str(H.port))
    try:
        os.makedirs(OPEN_DIR, exist_ok=True)
        open(mark, "w").close()
    except OSError:
        pass
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    try:
        os.remove(mark)
    except OSError:
        pass


if __name__ == "__main__":
    main()
