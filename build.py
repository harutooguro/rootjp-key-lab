"""Build a portable single HTML file and a source ZIP; no third-party packages."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parent
html = (root / "index.html").read_text(encoding="utf-8")
html = html.replace(
    '<link rel="stylesheet" href="styles.css">',
    "<style>\n" + (root / "styles.css").read_text(encoding="utf-8") + "\n</style>",
)
for name in ("crypto.js", "app.js"):
    script = (root / name).read_text(encoding="utf-8")
    if "</script" in script.lower():
        raise ValueError("An inline script contains an HTML closing-script sequence")
    html = html.replace(
        f'<script src="{name}" defer></script>', "<script defer>\n" + script + "\n</script>",
    )
# Inline classic scripts execute immediately: move them after the page's DOM.
scripts = []
for _ in range(2):
    start = html.index("<script defer>")
    end = html.index("</script>", start) + len("</script>")
    scripts.append(html[start:end].replace("<script defer>", "<script>"))
    html = html[:start] + html[end:]
html = html.replace("</body>", "\n".join(scripts) + "\n</body>")
(root / "key-lab.html").write_text(html, encoding="utf-8")

names = ["key-lab.html", "README.md", "index.html", "styles.css", "crypto.js", "app.js", "build.py", "tests/crypto.test.cjs"]
archive = root.parent / "key-lab-demo.zip"
with ZipFile(archive, "w", compression=ZIP_DEFLATED) as package:
    for name in names:
        package.write(root / name, arcname=f"key-lab/{name}")
print(f"Built {root / 'key-lab.html'} ({len(html.encode('utf-8')):,} bytes)")
print(f"Built {archive}")
