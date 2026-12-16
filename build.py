"""Build the installable XPI using only the Python standard library."""
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parent
ADDON = ROOT / "addon"
MANIFEST = json.loads((ADDON / "manifest.json").read_text("utf-8"))
XPI = ROOT / "dist" / f"PageGloss-{MANIFEST['version']}.xpi"


def build():
    assert all(MANIFEST["applications"]["zotero"].get(key)
               for key in ("id", "update_url", "strict_min_version", "strict_max_version"))
    xhtml = (ADDON / "preferences.xhtml").read_text("utf-8")
    ElementTree.fromstring('<root xmlns:html="http://www.w3.org/1999/xhtml">' + xhtml + '</root>')
    ElementTree.parse(ADDON / "icon.svg")
    XPI.parent.mkdir(exist_ok=True)
    with ZipFile(XPI, "w") as archive:
        for path in sorted(ADDON.iterdir()):
            if path.suffix in {".json", ".js", ".css", ".xhtml", ".svg"}:
                archive.writestr(ZipInfo(path.name), path.read_bytes(), compress_type=ZIP_DEFLATED)
    with ZipFile(XPI) as archive:
        assert archive.testzip() is None
        assert {"manifest.json", "bootstrap.js"}.issubset(archive.namelist())
    print(XPI)


if __name__ == "__main__":
    build()
