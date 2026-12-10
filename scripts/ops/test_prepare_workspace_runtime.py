import io
import os
import tarfile
import tempfile
import unittest
from pathlib import Path
from prepare_workspace_runtime import extract_runtime, private_directory, private_file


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

    def test_reject_malicious_headers_before_any_write(self):
        cases = [
            [("../escape", "file", b"x")],
            [("/absolute", "file", b"x")],
            [("dist/main.js", "file", b"duplicate")],
            [("link", "link", "../escape")],
            [("link", "link", "/etc/passwd")],
            [("link", "link", "missing")],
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


if __name__ == "__main__":
    unittest.main()
