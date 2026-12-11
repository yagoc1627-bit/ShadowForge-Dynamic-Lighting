from pathlib import Path, PurePosixPath
import base64, io, tarfile
root = Path(__file__).resolve().parent.parent
parts = sorted((root / ".upload").glob("payload-*.txt"))
if not parts: raise SystemExit("No payload fragments")
data = base64.b64decode("".join(p.read_text().strip() for p in parts), validate=True)
allowed = {'package.json', 'pnpm-lock.yaml', 'public/manifest.json', 'public/door.svg', 'public/light.svg', 'public/wall.svg', 'src/main.ts', 'src/style.css', 'src/controls-integration.md', 'src/controls.ts', 'src/geometry.d.ts', 'src/geometry.js', 'src/sync.d.ts', 'src/sync.js', 'src/vision-core.d.ts', 'src/vision-core.js', 'src/vision-integration.md', 'src/vision.ts', 'tests/geometry.test.mjs', 'tests/sync.test.mjs', 'tests/vision.test.mjs'}
with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as archive:
    members = archive.getmembers()
    if {m.name for m in members} != allowed or any(not m.isfile() for m in members):
        raise SystemExit("Unexpected or incomplete archive contents")
    for member in members:
        path = PurePosixPath(member.name)
        if path.is_absolute() or ".." in path.parts: raise SystemExit("Unsafe path")
        target = root.joinpath(*path.parts)
        target.parent.mkdir(parents=True, exist_ok=True)
        stream = archive.extractfile(member)
        if stream is None: raise SystemExit("Missing file data: " + member.name)
        target.write_bytes(stream.read())
print(f"Restored {len(members)} project files")
