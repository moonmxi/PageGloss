"""Create a disposable Zotero profile for a loopback-only integration test."""
import json
from pathlib import Path
import shutil
import sys
from tempfile import mkdtemp

from reportlab.pdfgen.canvas import Canvas

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from build import MANIFEST, XPI

scratch = Path(__file__).resolve().parents[1] / ".tests"
scratch.mkdir(exist_ok=True)
profile = Path(mkdtemp(prefix="PageGloss-", dir=scratch)).resolve()
extensions = profile / "extensions"
extensions.mkdir()
data = profile / "library"
data.mkdir()

prefs = {
    "extensions.autoDisableScopes": 0,
    "extensions.zotero.useDataDir": True,
    "extensions.zotero.dataDir": str(data),
    "extensions.zotero.firstRun2": False,
    "extensions.zotero.firstRunGuidance": False,
    "extensions.zotero.automaticScraperUpdates": False,
    "extensions.zotero.httpServer.enabled": False,
    "extensions.zotero.sync.autoSync": False,
    "extensions.zoteroWinWordIntegration.skipInstallation": True,
    "extensions.zoteroOpenOfficeIntegration.skipInstallation": True,
    "extensions.zotero.reader.sidebarOpen": False,
    "extensions.zotero.pane.layout": "standard",
}
(profile / "user.js").write_text("".join(
    f'user_pref("{k}", {json.dumps(v)});\n' for k, v in prefs.items()), "utf8")
pdf = Canvas(str(profile / "fixture.pdf"))
pdf.drawString(80, 700, "We estimate the effect of treatment on income.")
pdf.save()
shutil.copyfile(XPI, extensions / (MANIFEST["applications"]["zotero"]["id"] + ".xpi"))
harness_id = "pagegloss-test@zotero.local"
manifest = {"manifest_version": 2, "name": "PageGloss isolated test", "version": "1.0",
            "applications": {"zotero": {**MANIFEST["applications"]["zotero"], "id": harness_id}}}
harness = Path(__file__).with_name("zotero.js").read_text("utf8")
harness_path = profile / "test-addon"
harness_path.mkdir()
(harness_path / "manifest.json").write_text(json.dumps(manifest), "utf8")
(harness_path / "bootstrap.js").write_text("var expected = " + json.dumps(str(profile)) + ";\n" + harness, "utf8")
(extensions / harness_id).write_text(str(harness_path), "utf8")
print(profile)
