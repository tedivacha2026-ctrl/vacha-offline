import hashlib
import json
import os
from pathlib import Path
import sys
import zipfile

assets = Path(__file__).parent / "app/src/main/assets"
destination = Path(sys.argv[1])
destination.mkdir(parents=True, exist_ok=True)
names = [
    "index.html", "core.js", "runtime.js", "fetch.js", "compat.js",
    "mhd-reminders.js", "barcode.js", "icon-192.png", "icon-512.png",
]
bundle = destination / "web.zip"
with zipfile.ZipFile(bundle, "w", zipfile.ZIP_DEFLATED) as archive:
    for name in names:
        archive.write(assets / name, name)
with zipfile.ZipFile(bundle) as archive:
    assert archive.testzip() is None and set(archive.namelist()) == set(names)
assert bundle.stat().st_size <= 12 * 1024 * 1024
assert sum((assets / n).stat().st_size for n in names) <= 20 * 1024 * 1024
manifest = {
    "version": int(os.environ["GITHUB_RUN_NUMBER"]),
    "minNative": 4,
    "sha256": hashlib.sha256(bundle.read_bytes()).hexdigest(),
}
(destination / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
