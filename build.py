"""Build the installable XPI using only the Python standard library."""
import json
import re
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parent
ADDON = ROOT / "addon"
MANIFEST = json.loads((ADDON / "manifest.json").read_text("utf-8"))
XPI = ROOT / "dist" / f"PageGloss-{MANIFEST['version']}.xpi"


FILES = ("bootstrap.js", "context.js", "core.js", "icon.svg", "manifest.json",
         "preferences.css", "preferences.xhtml", "reader.js", "settings.js")


def build(tag=None):
    version = MANIFEST["version"]
    if not re.fullmatch(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}", version):
        raise ValueError("Expected a three-part version")
    if tag is not None and tag != f"v{version}":
        raise ValueError("Tag and manifest version differ")
    assert all(MANIFEST["applications"]["zotero"].get(key)
               for key in ("id", "update_url", "strict_min_version", "strict_max_version"))
    xhtml = (ADDON / "preferences.xhtml").read_text("utf-8")
    ElementTree.fromstring('<root xmlns:html="http://www.w3.org/1999/xhtml">' + xhtml + '</root>')
    ElementTree.parse(ADDON / "icon.svg")
    XPI.parent.mkdir(exist_ok=True)
    with ZipFile(XPI, "w") as archive:
        for name in FILES:
            path = ADDON / name
            if path.is_symlink():
                raise ValueError(f"Unexpected symlink in addon/{name}")
            data = path.read_bytes()
            if re.search(rb"sk-[a-zA-Z0-9_-]{16,}|gh[pousr]_[\w]{20,}|github_pat_[\w]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY", data):
                raise ValueError(f"Potential credential in addon/{name}")
            archive.writestr(ZipInfo(name), data, compress_type=ZIP_DEFLATED)
    with ZipFile(XPI) as archive:
        assert archive.testzip() is None
        assert tuple(archive.namelist()) == FILES
    print(XPI)


if __name__ == "__main__":
    build(*sys.argv[1:])
