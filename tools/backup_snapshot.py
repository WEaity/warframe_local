# -*- coding: utf-8 -*-
"""Create a full snapshot zip of the Warframe project (local backups only)."""
import os
import subprocess
import sys
import time
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "backups")
SKIP_DIRS = {"__pycache__", "node_modules", ".idea", ".vscode"}
SKIP_SUFFIX = (".pyc",)
SKIP_TOP = {"_backups", "backups"}


def git(*args):
    try:
        out = subprocess.run(
            ["git", *args],
            cwd=ROOT,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=60,
        )
        return (out.stdout or "").strip()
    except Exception as exc:  # noqa: BLE001
        return "git-error: %s" % exc


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    zip_path = os.path.join(OUT_DIR, "warframe_local_%s.zip" % stamp)
    files = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        rel_dir = os.path.relpath(dirpath, ROOT)
        top = rel_dir.split(os.sep)[0]
        if rel_dir == ".":
            dirnames[:] = [d for d in dirnames if d not in SKIP_TOP]
        dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS)
        if top in SKIP_TOP:
            continue
        for name in filenames:
            if name.endswith(SKIP_SUFFIX):
                continue
            files.append(os.path.join(dirpath, name))

    info = "\n".join(
        [
            "Warframe local project snapshot",
            "created: %s" % time.strftime("%Y-%m-%d %H:%M:%S"),
            "root: %s" % ROOT,
            "git HEAD: %s" % git("rev-parse", "HEAD"),
            "git HEAD subject: %s" % git("log", "-1", "--pretty=%s"),
            "",
            "git status --porcelain:",
            git("status", "--porcelain"),
            "",
            "file count: %d" % len(files),
        ]
    )

    t0 = time.time()
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for path in files:
            arc = os.path.relpath(path, ROOT)
            zf.write(path, arc)
        zf.writestr("_BACKUP_INFO.txt", info)

    size = os.path.getsize(zip_path)
    with zipfile.ZipFile(zip_path) as zf:
        bad = zf.testzip()
        count = len(zf.namelist())
    print("zip_path=%s" % zip_path)
    print("files=%d entries=%d size=%.2f MB elapsed=%.1fs" % (len(files), count, size / 1048576.0, time.time() - t0))
    print("integrity=%s" % ("OK" if bad is None else "BAD:%s" % bad))
    if bad is not None:
        sys.exit(1)


if __name__ == "__main__":
    main()
