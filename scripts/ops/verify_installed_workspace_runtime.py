"""Read-only byte-for-byte installed managed workspace release verification.

Run with the shared deployment lock held and a trusted operator checkout.
Verifies published provenance, both local archives, and the exact installed tree.
Does not install, read credentials, start services, change DNS, or activate.
"""
import argparse
import grp
import json
import os
import re
import stat
import tarfile
from pathlib import Path, PurePosixPath
from prepare_workspace_runtime import (
    API, WEB, MANIFEST, SUMS, API_REQUIRED, MAX_BYTES, MAX_MEMBERS,
    member_path, private_directory, private_file,
)
from durable_release import SHA, REQUIRED, durable_ok
import hashlib

CHUNK = 1024 * 1024


def bounded_digest(stream, size):
    if type(size) is not int or not 0 <= size <= MAX_BYTES:
        raise ValueError("Asset size outside accepted bounds")
    digest = hashlib.sha256()
    remaining = size
    while remaining:
        data = stream.read(min(CHUNK, remaining))
        if not data:
            raise ValueError("Truncated asset")
        digest.update(data)
        remaining -= len(data)
    if stream.read(1):
        raise ValueError("Asset grew during verification")
    return digest.hexdigest()


def check_asset(stream, evidence):
    stream.seek(0)
    size = evidence["size"]
    if os.fstat(stream.fileno()).st_size != size or bounded_digest(stream, size) != evidence["sha256"]:
        raise ValueError("Asset digest mismatch")
    stream.seek(0)


def verify_tree(stream, root, required, *, owner, group):
    """Compare a trusted archive with an existing root-owned, non-writable tree.

    No archive member is extracted. Links are compared as link text, never
    followed. The caller coordinates with trusted privileged deployment jobs.
    """
    root = Path(root)
    top = root.lstat()
    if root.resolve() != root or not stat.S_ISDIR(top.st_mode) or top.st_uid != owner or top.st_gid != group or stat.S_IMODE(top.st_mode) != 0o750:
        raise ValueError("Unsafe installed runtime root")

    actual = {}
    def walk_error(error):
        raise error
    for directory, dirs, files in os.walk(root, followlinks=False, onerror=walk_error):
        for name in dirs + files:
            path = Path(directory) / name
            relative = path.relative_to(root).as_posix()
            member_path(relative)
            s = path.lstat()
            if len(actual) >= MAX_MEMBERS or s.st_uid != owner:
                raise ValueError("Unexpected installed ownership or entry limit")
            if stat.S_ISLNK(s.st_mode):
                actual[relative] = ("link", os.readlink(path), s)
            elif stat.S_ISDIR(s.st_mode) and stat.S_IMODE(s.st_mode) == 0o755:
                actual[relative] = ("dir", None, s)
            elif stat.S_ISREG(s.st_mode) and s.st_nlink == 1 and stat.S_IMODE(s.st_mode) in (0o644, 0o755):
                actual[relative] = ("file", None, s)
            else:
                raise ValueError("Unsafe installed mode, link count or entry type")
    expected = {}
    total = count = 0
    def parents(name):
        for parent in PurePosixPath(name).parents:
            key = str(parent)
            if key == ".":
                continue
            if expected.get(key, "dir") != "dir":
                raise ValueError("Non-directory archive ancestor")
            expected.setdefault(key, "dir")
            if len(expected) > MAX_MEMBERS:
                raise ValueError("Archive entry limit")
    seen = set()
    stream.seek(0)
    # Streaming archive traversal compares each member once, without expanding
    # another copy on disk. Only digest-verified trusted archives are accepted
    # by the CLI. No archive paths are ever used to write to the host.
    with tarfile.open(fileobj=stream, mode="r|gz") as archive:
        for m in archive:
            count += 1
            if count > MAX_MEMBERS or m.sparse is not None or m.size < 0:
                raise ValueError("Archive member limit")
            name = member_path(m.name)
            if name == "." and m.isdir():
                continue
            if name == "." or name in seen or not (m.isdir() or m.isfile() or m.issym()):
                raise ValueError("Unexpected archive entry")
            seen.add(name)
            parents(name)
            kind = "dir" if m.isdir() else "file" if m.isfile() else "link"
            if name in expected and (expected[name] != "dir" or kind != "dir"):
                raise ValueError("Archive ancestor conflict")
            expected[name] = kind
            if len(expected) > MAX_MEMBERS or name not in actual or actual[name][0] != kind:
                raise ValueError("Installed entry missing or changed")
            if kind == "link":
                if actual[name][1] != m.linkname:
                    raise ValueError("Installed link changed")
            elif kind == "file":
                total += m.size
                if total > MAX_BYTES or actual[name][2].st_size != m.size:
                    raise ValueError("Installed size mismatch")
                mode = 0o755 if m.mode & 0o111 else 0o644
                if stat.S_IMODE(actual[name][2].st_mode) != mode:
                    raise ValueError("Installed executable mode mismatch")
                # All ancestors were independently inventoried as physical
                # directories; reject replacement at file open as well.
                for parent in PurePosixPath(name).parents:
                    if str(parent) != "." and actual.get(str(parent), (None,))[0] != "dir":
                        raise ValueError("Unsafe installed ancestor")
                fd = os.open(root / name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
                with os.fdopen(fd, "rb") as installed, archive.extractfile(m) as packaged:
                    opened = os.fstat(installed.fileno())
                    before = actual[name][2]
                    if (opened.st_dev, opened.st_ino, opened.st_mode, opened.st_uid, opened.st_nlink, opened.st_size) != (before.st_dev, before.st_ino, before.st_mode, before.st_uid, before.st_nlink, before.st_size):
                        raise ValueError("Installed file changed")
                    if bounded_digest(installed, m.size) != bounded_digest(packaged, m.size):
                        raise ValueError("Installed bytes differ from release")
                    after = os.fstat(installed.fileno())
                    if (after.st_size, after.st_mtime_ns, after.st_ctime_ns) != (opened.st_size, opened.st_mtime_ns, opened.st_ctime_ns):
                        raise ValueError("Installed file changed during verification")
    if set(actual) != set(expected) or any(actual[k][0] != v for k, v in expected.items()):
        raise ValueError("Extra or unexpected installed entries")
    if any(expected.get(name) != "file" for name in required):
        raise ValueError("Required runtime entry missing")
    return {"entries": len(actual), "regularBytes": total}


def verify_installed(code, sha, assets, receipt, source):
    if os.geteuid() != 0 or not re.fullmatch(r"[a-z][a-z0-9_]{2,22}", code) or not SHA.fullmatch(sha):
        raise ValueError("Exact root operator workspace identity required")
    assets = private_directory(assets)
    if set(p.name for p in assets.iterdir()) != REQUIRED["postgres"] or not durable_ok(sha, "postgres", {sha: receipt}, source):
        raise ValueError("Permanent runtime provenance unverified")
    evidence = receipt["assets"]
    for name in (MANIFEST, SUMS):
        with private_file(assets / name) as f:
            check_asset(f, evidence[name])
            wanted = ("database_engine=postgresql\ncommit=" + sha + "\n" if name == MANIFEST else
                      "".join(evidence[n]["sha256"] + "  " + n + "\n" for n in sorted((API, WEB, MANIFEST))))
            if f.read(4097).decode("ascii") != wanted:
                raise ValueError("Manifest mismatch")
    root = Path("/opt/isusupro-instances") / code / "releases" / sha
    for path in (root, root.parent, root.parent.parent, root.parent.parent.parent):
        s = path.lstat()
        if not stat.S_ISDIR(s.st_mode) or s.st_uid != 0 or stat.S_IMODE(s.st_mode) != 0o755:
            raise ValueError("Unsafe installed ancestor")
    if set(p.name for p in root.iterdir()) != {"api", "web"}:
        raise ValueError("Unexpected runtime root contents")
    result = {}
    for archive, part, suffix, required in ((API, "api", "a", API_REQUIRED), (WEB, "web", "w", ["server.js"])):
        group = grp.getgrnam("isu-" + code + "-" + suffix).gr_gid
        with private_file(assets / archive) as f:
            check_asset(f, evidence[archive])
            result[part] = verify_tree(f, root / part, required, owner=0, group=group)
            check_asset(f, evidence[archive])
    return {"scope": "installed_runtime_byte_verification", "instanceCode": code, "releaseSha": sha,
            "archives": "verified_permanent_release", "installed": result,
            "activation": "not_assessed", "databaseAndServices": "not_assessed"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--code", required=True)
    parser.add_argument("--sha", required=True)
    parser.add_argument("--assets", required=True, type=Path)
    parser.add_argument("--receipt", required=True, type=Path)
    parser.add_argument("--source", required=True, type=Path)
    args = parser.parse_args()
    try:
        with private_file(args.receipt) as f:
            raw = f.read(65537)
            if len(raw) > 65536:
                raise ValueError("Receipt too large")
            receipt = json.loads(raw)
        print(json.dumps(verify_installed(args.code, args.sha, args.assets, receipt, args.source), indent=2))
    except (OSError, ValueError, KeyError, TypeError, tarfile.TarError):
        parser.exit(1, "Installed runtime verification failed; no files or services modified.\n")


if __name__ == "__main__":
    main()
