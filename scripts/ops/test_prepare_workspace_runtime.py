import io
import hashlib
import json
import os
import tarfile
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path
from verify_installed_workspace_runtime import verify_tree
from prepare_workspace_runtime import extract_runtime, private_directory, private_file, prepare, API, WEB, MANIFEST, SUMS


def make_archive(entries):
    f = io.BytesIO()
    with tarfile.open(fileobj=f, mode="w:gz") as t:
        for name, kind, value in entries:
            m = tarfile.TarInfo(name)
            if kind == "file":
                m.size = len(value)
                m.mode = 0o4777
                t.addfile(m, io.BytesIO(value))
            else:
                m.type = {"dir": tarfile.DIRTYPE, "link": tarfile.SYMTYPE,
                          "hard": tarfile.LNKTYPE, "fifo": tarfile.FIFOTYPE}[kind]
                m.linkname = value
                t.addfile(m)
    f.seek(0)
    return f


class PrepareRuntimeTests(unittest.TestCase):
    def test_valid_extraction_and_internal_npm_link(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            f = make_archive([("./dist/main.js", "file", b"fixture"),
                              ("node_modules/tool/cli.js", "file", b"tool"),
                              ("node_modules/.bin/tool", "link", "../tool/cli.js")])
            r = extract_runtime(f, root, ["dist/main.js"])
            self.assertEqual(r["entries"], 3)
            self.assertEqual((root / "dist/main.js").read_bytes(), b"fixture")
            self.assertEqual((root / "dist/main.js").stat().st_mode & 0o7777, 0o755)
            self.assertEqual((root / "node_modules/.bin/tool").read_bytes(), b"tool")

    def test_independent_installed_byte_verification(self):
        entries = [("dist/main.js", "file", b"fixture"),
                   ("node_modules/tool/cli.js", "file", b"tool"),
                   ("node_modules/.bin/tool", "link", "../tool/cli.js")]
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            extract_runtime(make_archive(entries), root, ["dist/main.js"])
            for directory, dirs, files in os.walk(root):
                for name in dirs:
                    p = Path(directory) / name
                    if not p.is_symlink():
                        p.chmod(0o755)
            root.chmod(0o750)
            def verify():
                return verify_tree(make_archive(entries), root, ["dist/main.js"],
                                   owner=os.geteuid(), group=os.getegid())
            self.assertEqual(verify()["regularBytes"], 11)
            file = root / "dist/main.js"
            file.write_bytes(b"altered")
            with self.assertRaises(ValueError):
                verify()
            file.write_bytes(b"fixture")
            file.chmod(0o777)
            with self.assertRaises(ValueError):
                verify()
            file.chmod(0o755)
            extra = root / "extra"
            extra.write_bytes(b"x")
            with self.assertRaises(ValueError):
                verify()
            extra.unlink()
            link = root / "node_modules/.bin/tool"
            link.unlink()
            link.symlink_to("/etc/passwd")
            with self.assertRaises(ValueError):
                verify()
            link.unlink()
            link.symlink_to("../tool/cli.js")
            self.assertEqual(verify()["regularBytes"], 11)

    def test_reject_malicious_headers_before_any_write(self):
        cases = [
            [("../escape", "file", b"x")],
            [("/absolute", "file", b"x")],
            [("dist/main.js", "file", b"duplicate")],
            [("link", "link", "../escape")],
            [("link", "link", "/etc/passwd")],
            [("link", "link", "missing")],
            [("dir", "dir", ""), ("dir/link", "link", "../dist/main.js"), ("chain", "link", "dir/link/../main.js")],
            [("link", "link", "../dist/main.js")],
            [("link", "hard", "dist/main.js")],
            [("fifo", "fifo", "")],
            [("dist", "link", "dist/main.js")],
            [("other", "file", b"x"), ("other/child", "file", b"x")],
        ]
        for entries in cases:
            with self.subTest(entries=entries), tempfile.TemporaryDirectory() as d:
                root = Path(d)
                f = make_archive([("dist/main.js", "file", b"fixture")] + entries)
                with self.assertRaises(ValueError):
                    extract_runtime(f, root, ["dist/main.js"])
                self.assertEqual(list(root.iterdir()), [])

    def test_required_files_and_no_overwrite(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            with self.assertRaises(ValueError):
                extract_runtime(make_archive([("other", "file", b"x")]), p, ["server.js"])
            (p / "existing").write_text("preserve")
            with self.assertRaises(ValueError):
                extract_runtime(make_archive([("server.js", "file", b"x")]), p, ["server.js"])
            self.assertEqual((p / "existing").read_text(), "preserve")

    def test_private_paths_and_links(self):
        with tempfile.TemporaryDirectory(prefix="isu-runtime-", dir="/tmp") as d:
            root = Path(d)
            self.assertEqual(private_directory(root), root)
            p = root / "asset"
            p.write_text("fixture")
            with private_file(p) as f:
                self.assertEqual(f.read(), b"fixture")
            p.chmod(0o666)
            with self.assertRaises(ValueError):
                private_file(p)
            p.chmod(0o600)
            (root / "alias").symlink_to(p)
            with self.assertRaises(OSError):
                private_file(root / "alias")
            os.link(p, root / "hard")
            with self.assertRaises(ValueError):
                private_file(p)
            root.chmod(0o755)
            with self.assertRaises(ValueError):
                private_directory(root)

    def test_full_preparation_with_mocked_remote_authority_only(self):
        sha = "a" * 40
        with tempfile.TemporaryDirectory(prefix="isu-runtime-", dir="/tmp") as d:
            root = Path(d)
            assets, out = root / "assets", root / "out"
            assets.mkdir(mode=0o700)
            out.mkdir(mode=0o700)
            files = {
                API: make_archive([
                    ("dist/main.js", "file", b"fixture"),
                    ("tenant-api-launch.mjs", "file", b"fixture"),
                    ("node_modules/.prisma/client/schema.prisma", "file", b'provider = "postgresql"'),
                    ("node_modules/.prisma/client/libquery_engine-rhel-openssl-3.0.x.so.node", "file", b"fixture"),
                    ("node_modules/.prisma/client/libquery_engine-debian-openssl-3.0.x.so.node", "file", b"fixture"),
                ]).getvalue(),
                WEB: make_archive([("server.js", "file", b"fixture")]).getvalue(),
                MANIFEST: ("database_engine=postgresql\ncommit=" + sha + "\n").encode(),
            }
            files[SUMS] = "".join(hashlib.sha256(files[n]).hexdigest() + "  " + n + "\n" for n in sorted(files)).encode()
            receipt = {"tag": "postgres-runtime-" + sha, "verified_download": True, "assets": {
                n: {"size": len(b), "sha256": hashlib.sha256(b).hexdigest()} for n, b in files.items()
            }}
            for name, data in files.items():
                (assets / name).write_bytes(data)
            # Only the remote authorization check is mocked. Every asset is
            # actually hashed and extracted by the production preparation code.
            with patch("prepare_workspace_runtime.durable_ok", return_value=False):
                with self.assertRaises(ValueError):
                    prepare(sha, assets, receipt, root, out)
                self.assertEqual(list(out.iterdir()), [])
            with patch("prepare_workspace_runtime.durable_ok", return_value=True):
                first = prepare(sha, assets, receipt, root, out)
                second = prepare(sha, assets, receipt, root, out)
                self.assertNotEqual(first, second)
                r = json.loads((first / "PREPARED-RUNTIME.json").read_text())
                self.assertEqual(r["releaseSha"], sha)
                self.assertEqual(r["activation"], "disabled")
                self.assertEqual(r["installation"], "not_authorized")
                self.assertEqual((first / "PREPARED-RUNTIME.json").stat().st_mode & 0o777, 0o600)
                (assets / WEB).write_bytes(b"altered")
                with self.assertRaises(ValueError):
                    prepare(sha, assets, receipt, root, out)
                self.assertEqual(len(list(out.glob("*/PREPARED-RUNTIME.json"))), 2)


if __name__ == "__main__":
    unittest.main()
