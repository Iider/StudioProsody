"""Python 3.12 标准库即可执行。重建复核表，并检查首批素材快照。"""

import csv
import hashlib
import json
import sys
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
idx = root / "索引"
manifests = list((root / "素材").glob("*/片段清单.csv"))
if len(manifests) > 1:
    raise ValueError("素材目录下有多份片段清单，请只保留一份")
data = manifests[0].parent if manifests else root / "素材/片段"
archive = root / "备份" / (data.name + ".zip")
snapshot = root / "备份/首批文件.sha256"
rows = [json.loads(s) for s in (idx / "样本.jsonl").read_text("utf8").splitlines()]
with (data / "片段清单.csv").open(encoding="utf-8-sig", newline="") as fp:
    manifest = list(csv.reader(fp))[1:]
if not rows or len(rows) != len(manifest) or len({r["id"] for r in rows}) != len(rows):
    sys.exit("首批索引数量异常")
with zipfile.ZipFile(archive) as z:
    entries = [n for n in z.namelist() if not n.endswith("/")]
    if len(entries) != len(set(entries)) or set(entries) != {
        f.relative_to(data).as_posix() for f in data.rglob("*") if f.is_file()
    }:
        sys.exit("备份数量异常")
    for name in entries:
        if z.read(name) != (data / name).read_bytes():
            sys.exit("备份不一致 " + name)
files = sorted(x for x in (root / "素材").rglob("*") if x.is_file()) + [archive]
hashes = {}
for p in files:
    with p.open("rb") as fp:
        hashes[p.relative_to(root).as_posix()] = hashlib.file_digest(
            fp, "sha256"
        ).hexdigest()
for r, record in zip(rows, manifest):
    wav, _, old, _, _, _, state, text = record
    if (r["id"], r["audio"], r["original_id"], r["status"], r["text"]) != (
        Path(wav).stem,
        (data / wav).relative_to(root).as_posix(),
        old,
        state,
        text,
    ):
        sys.exit("索引与清单不一致 " + r["id"])
    if hashes[r["audio"]] != r["sha256"]:
        sys.exit("音频与索引不一致 " + r["id"])
    if any(c[1] > r["start_ms"] for c in r["before"]) or any(
        c[0] < r["end_ms"] for c in r["after"]
    ):
        sys.exit("上下文重叠 " + r["id"])
report = "".join(f"{h}  {name}\n" for name, h in hashes.items())
if "--init" in sys.argv:
    with snapshot.open("x", encoding="utf8") as fp:
        fp.write(report)
if report != snapshot.read_text("utf8"):
    sys.exit("首批素材已变化，请核对备份")
with (idx / "语气库速查.csv").open(encoding="utf-8-sig", newline="") as fp:
    table = list(csv.reader(fp))
if len(table) != len(rows) + 1 or any(
    (a[0], a[1], a[8], a[10]) != (r["id"], r["status"], r["text"], r["audio"])
    for a, r in zip(table[1:], rows)
):
    sys.exit("速查表不匹配")
for title, test in [
    ("上下文复核", lambda r: bool(r["flags"])),
    (
        "首轮候选",
        lambda r: (
            not r["flags"]
            and r["status"] == "已验收"
            and 3000 <= r["duration_ms"] <= 10000
        ),
    ),
]:
    selected = [a for a, r in zip(table[1:], rows) if test(r)]
    with (idx / (title + ".csv")).open("w", encoding="utf-8-sig", newline="") as fp:
        csv.writer(fp).writerows([table[0]] + selected)
    print(title, len(selected))
print("通过", len(hashes), "个文件，", len(rows), "条索引")
