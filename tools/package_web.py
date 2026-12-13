"""Build a lightweight, static-host-ready web release (~13 MB zip) without heavy offline tree packs."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import shutil
import zipfile
from package_local import validate_name

ROOT = Path(__file__).resolve().parents[1]
PREFIX = 'tidelands-web/'


def collect_web_files():
    paths = [Path(name) for name in ('index.html', 'styles.css', 'serve.py')]
    paths += sorted(Path('src') / p.name for p in (ROOT / 'src').glob('*.js'))
    paths += [Path('vendor') / name for name in ('three.module.min.js', 'three.core.min.js', 'THREE-LICENSE', 'README.md')]
    paths += [Path('vendor/addons') / name for name in ('loaders/GLTFLoader.js', 'utils/BufferGeometryUtils.js', 'README.md')]
    # Include lightweight ground, rock, woodland and character assets; omit 227 MB offline tree packs.
    for folder in ('ground', 'rock'):
        paths += sorted(p.relative_to(ROOT) for p in (ROOT / 'assets' / folder).rglob('*') if p.is_file() and p.suffix in ('.jpg', '.json'))
    for folder, extras in (('characters', ['action-landmarks.json', 'provenance.json']), ('woodland', ['provenance.json'])):
        manifest_path = ROOT / 'assets' / folder / 'provenance.json'
        if manifest_path.exists():
            rows = json.loads(manifest_path.read_text())['files']
            for asset_name, row in rows.items():
                rel = Path('assets') / folder / asset_name
                target = ROOT / rel
                if not target.resolve().is_relative_to(ROOT.resolve()) or target.is_symlink():
                    raise ValueError(f'非法资源路径：{rel}')
                if hashlib.sha256(target.read_bytes()).hexdigest() != row['sha256']:
                    raise ValueError(f'资源校验不匹配：{rel}')
                paths.append(rel)
            for extra in extras:
                p = Path('assets') / folder / extra
                if (ROOT / p).exists():
                    paths.append(p)
    # Deduplicate while preserving deterministic order.
    seen, ordered = set(), []
    for p in paths:
        s = str(p)
        if s not in seen:
            seen.add(s)
            ordered.append(p)
    return ordered


def build_web(name='tidelands-v1_2-web', stage='v1.2 Web Lightweight Release'):
    validate_name(name)
    paths = collect_web_files()
    contents = {str(p): (ROOT / p).read_bytes() for p in paths}
    manifest = {
        'project': '潮生群岛',
        'profile': 'web-lightweight',
        'stage': stage,
        'files': {k: {'bytes': len(v), 'sha256': hashlib.sha256(v).hexdigest()} for k, v in sorted(contents.items())},
    }
    contents['web-manifest.json'] = (json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode()

    out = ROOT / 'dist'
    out.mkdir(exist_ok=True)
    site_dir = out / name
    if site_dir.exists():
        shutil.rmtree(site_dir)
    for rel, data in sorted(contents.items()):
        dest = site_dir / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for rel, data in sorted(contents.items()):
            info = zipfile.ZipInfo(PREFIX + rel, date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data)
    zip_bytes = buffer.getvalue()
    archive_path = out / (name + '.zip')
    archive_path.write_bytes(zip_bytes)

    uncompressed = sum(len(v) for v in contents.values())
    report = {
        **manifest,
        'archive': archive_path.name,
        'siteDir': str(site_dir.relative_to(ROOT)),
        'uncompressedBytes': uncompressed,
        'archiveBytes': len(zip_bytes),
        'archiveSha256': hashlib.sha256(zip_bytes).hexdigest(),
        'archiveEntries': len(contents),
    }
    (out / (name + '.json')).write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({k: report[k] for k in ('archive', 'siteDir', 'uncompressedBytes', 'archiveBytes', 'archiveSha256', 'archiveEntries')}, ensure_ascii=False))
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='构建轻量静态网页可部署包（不含 227MB 离线树源）')
    parser.add_argument('--name', default='tidelands-v1_2-web', help='输出包名与静态目录名')
    parser.add_argument('--stage', default='v1.2 Web Lightweight Release', help='版本阶段说明')
    args = parser.parse_args()
    build_web(args.name, args.stage)
