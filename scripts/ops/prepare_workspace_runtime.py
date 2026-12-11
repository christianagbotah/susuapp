"""Prepare an offline, immutable-release candidate from permanent PostgreSQL assets.

No database, systemd, DNS, credentials or existing runtime modifications.
"""
import argparse
import hashlib
import json
import os
import posixpath
import re
import shutil
import stat
import tarfile
import tempfile
from pathlib import Path, PurePosixPath
from durable_release import SHA, REQUIRED, durable_ok

MAX_BYTES = 2 * 1024**3
MAX_MEMBERS = 100000
API = "isusu-postgres-api-runtime.tar.gz"
WEB = "isusu-web-runtime.tar.gz"
MANIFEST = "isusu-postgres-runtime-manifest.txt"
SUMS = "RUNTIME-SHA256SUMS.txt"
API_REQUIRED = ["dist/main.js", "tenant-api-launch.mjs", "node_modules/.prisma/client/schema.prisma",
                "node_modules/.prisma/client/libquery_engine-rhel-openssl-3.0.x.so.node",
                "node_modules/.prisma/client/libquery_engine-debian-openssl-3.0.x.so.node"]


def private_directory(path):
    p = Path(path)
    if not p.is_absolute() or p.resolve() != p or not any(
        parent in p.parents for parent in (Path("/tmp"), Path("/opt/isusupro-staging"))
    ):
        raise ValueError("Dedicated physical staging directory required")
    s = p.lstat()
    if not stat.S_ISDIR(s.st_mode) or s.st_uid != os.geteuid() or s.st_mode & 0o077:
        raise ValueError("Private owned staging directory required")
    return p


def private_file(path):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        s = os.fstat(fd)
        if not stat.S_ISREG(s.st_mode) or s.st_nlink != 1 or s.st_uid != os.geteuid() or s.st_mode & 0o022:
            raise ValueError("Unsafe release asset")
        return os.fdopen(fd, "rb")
    except BaseException:
        os.close(fd)
        raise


def hash_stream(f):
    h = hashlib.sha256()
    for block in iter(lambda: f.read(1024 * 1024), b""):
        h.update(block)
    return h.hexdigest()


def verify_asset(f, evidence):
    f.seek(0)
    if os.fstat(f.fileno()).st_size != evidence["size"] or hash_stream(f) != evidence["sha256"]:
        raise ValueError("Release asset digest or size mismatch")
    f.seek(0)


def member_path(name):
    if not name or len(name) > 4096 or name.startswith("/") or "\\" in name or any(ord(c) < 32 or ord(c) == 127 for c in name):
        raise ValueError("Unsafe archive path")
    parts = PurePosixPath(name).parts
    if ".." in parts:
        raise ValueError("Archive traversal")
    return posixpath.normpath(name)


def extract_runtime(f, destination, required):
    """Validate all headers before writing; copy bytes, never tar owner/mode metadata."""
    dest = Path(destination)
    if not dest.is_dir() or dest.is_symlink() or any(dest.iterdir()):
        raise ValueError("Empty private extraction directory required")
    with tarfile.open(fileobj=f, mode="r:gz") as archive:
        entries = {}
        total = 0
        for count, m in enumerate(archive, 1):
            if count > MAX_MEMBERS or m.sparse is not None:
                raise ValueError("Archive header limit or sparse entry")
            name = member_path(m.name)
            if name == "." and m.isdir():
                continue
            if name == "." or name in entries or not (m.isdir() or m.isfile() or m.issym()):
                raise ValueError("Unsupported or duplicate archive entry")
            if m.size < 0 or len(entries) >= MAX_MEMBERS:
                raise ValueError("Archive limits exceeded")
            total += m.size
            if total > MAX_BYTES:
                raise ValueError("Archive expansion limit exceeded")
            entries[name] = m
        for name, m in entries.items():
            for parent in PurePosixPath(name).parents:
                if str(parent) in entries and not entries[str(parent)].isdir():
                    raise ValueError("Non-directory archive ancestor")
            if m.issym():
                target = m.linkname
                if not target or target.startswith("/") or "\\" in target or any(ord(c) < 32 or ord(c) == 127 for c in target):
                    raise ValueError("Unsafe archive symlink")
                # Walk the target without following any other link, even if a
                # later '..' would hide that link from lexical normalization.
                parts = list(PurePosixPath(name).parent.parts)
                for component in target.split("/"):
                    if component in ("", "."):
                        continue
                    if component == "..":
                        if not parts:
                            raise ValueError("Archive symlink escapes")
                        parts.pop()
                    else:
                        parts.append(component)
                    entry = entries.get("/".join(parts))
                    if entry is not None and entry.issym():
                        raise ValueError("Chained archive symlink")
                resolved = "/".join(parts)
                if resolved not in entries or not (entries[resolved].isfile() or entries[resolved].isdir()):
                    raise ValueError("Archive symlink lacks a regular target")
        if any(name not in entries or not entries[name].isfile() for name in required):
            raise ValueError("Required packaged entry missing")
        for name, m in entries.items():
            if m.isdir():
                (dest / name).mkdir(parents=True, exist_ok=True, mode=0o755)
        # A symlink can never become an ancestor of a regular file: links are written last.
        for name, m in entries.items():
            if m.isfile():
                p = dest / name
                p.parent.mkdir(parents=True, exist_ok=True, mode=0o755)
                with archive.extractfile(m) as src, p.open("xb") as out:
                    shutil.copyfileobj(src, out, length=1024 * 1024)
                if p.stat().st_size != m.size:
                    raise ValueError("Incomplete archive member")
                p.chmod(0o755 if m.mode & 0o111 else 0o644)
        for name, m in entries.items():
            if m.issym():
                p = dest / name
                p.parent.mkdir(parents=True, exist_ok=True, mode=0o755)
                p.symlink_to(m.linkname)
    return {"entries": len(entries), "expandedBytes": total}


def prepare(sha, assets, receipt, source, output_root):
    if not SHA.fullmatch(sha):
        raise ValueError("Exact release SHA required")
    assets = private_directory(assets)
    output_root = private_directory(output_root)
    if set(p.name for p in assets.iterdir()) != REQUIRED["postgres"]:
        raise ValueError("Unexpected permanent release assets")
    if not durable_ok(sha, "postgres", {sha: receipt}, source):
        raise ValueError("Permanent release recovery evidence not verified")
    evidence = receipt["assets"]
    # The manifest and checksums must themselves be bound by the remote release.
    for name in (MANIFEST, SUMS):
        with private_file(assets / name) as f:
            verify_asset(f, evidence[name])
            if f.read(4097).decode("ascii") != (
                "database_engine=postgresql\ncommit=" + sha + "\n" if name == MANIFEST else
                "".join(evidence[n]["sha256"] + "  " + n + "\n" for n in sorted((API, WEB, MANIFEST)))
            ):
                raise ValueError("Unexpected release manifest contents")
    # Never overwrite or extract into a live runtime. A failed partial candidate
    # is retained privately with no completion receipt.
    dest = Path(tempfile.mkdtemp(prefix="runtime-" + sha[:12] + "-", dir=output_root))
    results = {}
    for name, subdir, required in (
        (API, "api", API_REQUIRED),
        (WEB, "web", ["server.js"]),
    ):
        target = dest / subdir
        target.mkdir(mode=0o700)
        with private_file(assets / name) as f:
            verify_asset(f, evidence[name])
            results[subdir] = extract_runtime(f, target, required)
            verify_asset(f, evidence[name])
    schema = (dest / "api/node_modules/.prisma/client/schema.prisma").read_text()
    if not re.search(r'provider\s*=\s*"postgresql"', schema):
        raise ValueError("Packaged API database engine is not PostgreSQL")
    result = {"scope": "offline_postgres_runtime_candidate", "releaseSha": sha,
              "archiveEvidence": evidence, "extraction": results,
              "installation": "not_authorized", "activation": "disabled"}
    with (dest / "PREPARED-RUNTIME.json").open("x") as f:
        json.dump(result, f, indent=2)
        f.write("\n")
    (dest / "PREPARED-RUNTIME.json").chmod(0o600)
    return dest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sha", required=True)
    parser.add_argument("--assets", required=True, type=Path)
    parser.add_argument("--receipt", required=True, type=Path)
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--output-root", required=True, type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    try:
        with private_file(args.receipt) as f:
            raw = f.read(65537)
            if len(raw) > 65536:
                raise ValueError("Receipt too large")
            receipt = json.loads(raw)
        print(prepare(args.sha, args.assets, receipt, args.source, args.output_root))
    except (OSError, ValueError, KeyError, TypeError, tarfile.TarError):
        parser.exit(1, "Runtime preparation rejected; no installation or activation performed.\n")


if __name__ == "__main__":
    main()
