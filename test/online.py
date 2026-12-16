"""Run paid DeepSeek calls in an isolated Zotero 10 profile on Windows."""
from getpass import getpass
import json
import os
from pathlib import Path
from statistics import median
import subprocess
import sys
import textwrap

from reportlab.pdfgen.canvas import Canvas

if __name__ != "__main__":
    raise SystemExit

exe = Path(next((arg for arg in sys.argv[1:] if arg != "--infra"), r"D:\tools\Zotero\zotero.exe"))
assert exe.is_file()
from prepare import data, profile, harness_path

examples = [
    ("We increased the sample size to achieve 90% ", "power", " to detect a small treatment effect."),
    ("", "Failure to reject the null hypothesis does not establish equivalence. The 95% CI (-0.08 to 0.14) crossed zero.", ""),
    ("The sensor draws less than 5 mW of ", "power", " in idle mode."),
    ("Lowering the retrieval threshold increased ", "recall", " at the expense of precision."),
    ("", "For n >= 2, the algorithm runs in O(n log n) time and uses O(n) auxiliary space [12].", ""),
    ("", "The effect was small but statistically significant.", ""),
    ("", "Although the upgrade resolved the transitive dependency conflict, it did not restore binary compatibility. Only 17 of the 23 projects that compiled successfully passed all regression tests, suggesting that compilation alone may overestimate the success rate of automated upgrades.", ""),
]
if "--infra" in sys.argv:
    examples = [
        ("The runtime schedules one ", "collective", " per gradient bucket."),
        ("Within a rack, the GPUs exchange gradients over the high-bandwidth ", "fabric", "."),
        ("Each switch performs an in-network ", "reduction", " on partial sums."),
        ("", "Each rank launches an asynchronous AllReduce to overlap communication with computation.", ""),
        ("", "A ReduceScatter followed by an AllGather produces the same result as an AllReduce.", ""),
        ("", "The 22% reduction in cross-rack traffic did not improve end-to-end throughput because the bottleneck shifted to the intra-node links.", ""),
        ("", "The rank of the matrix is bounded by the smaller of its two dimensions.", ""),
        ("We evaluate ", "CAR", " on a 64-GPU cluster."),
    ]
pdf = Canvas(str(profile / "samples.pdf"))
pdf.setFont("Helvetica", 10)
y = 745
for row in examples:
    for line in textwrap.wrap("".join(row), width=88, break_on_hyphens=False):
        pdf.drawString(48, y, line)
        y -= 16
    y -= 19
pdf.save()
harness = Path(__file__).with_suffix(".js").read_text("utf8")
(harness_path / "bootstrap.js").write_text(
    f"var expected = {json.dumps(str(profile))}, samples = {json.dumps(examples)};\n" + harness,
    "utf8")
token = getpass(f"DeepSeek API Key ({len(examples)} paid requests, hidden): ").strip()
if not token:
    raise SystemExit("No key supplied")
with (profile / "stderr.log").open("wb") as err:
    app = subprocess.Popen(
        [str(exe), "-no-remote", "-headless", "-profile", str(profile), "-datadir", str(data), "-purgecaches"],
        env={**os.environ, "PAGEGLOSS_TEST_TOKEN": token}, creationflags=subprocess.CREATE_NO_WINDOW,
        stdout=subprocess.DEVNULL, stderr=err)
    del token
    app.wait(timeout=270)
result = json.loads((profile / "online.json").read_text("utf8"))
for row in result["rows"]:
    print(json.dumps(row, ensure_ascii=False))
if result.get("error"):
    raise SystemExit(result["error"])
for field in ("first", "total"):
    print(field, median(row[field] for row in result["rows"]), "ms")
