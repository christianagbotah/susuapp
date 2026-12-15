"""Synthetic recovery evidence tests; no network or production data."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location(
    'evidence', Path(__file__).with_name('offsite-replica-evidence.py'))
evidence = importlib.util.module_from_spec(spec)
spec.loader.exec_module(evidence)

class ReplicaIntentTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name).resolve()
        self.b = root / 'backup-20261215T123000Z-AbCd12'
        self.c = root / 'config'
        self.pending = self.b / 'offsite-pending'
        for d in (self.b, self.c, self.pending):
            d.mkdir(mode=0o700)
        for n in evidence.SOURCE:
            self.write(self.b / n, 'fixture-' + n)
        self.write(self.c / 'recipient', 'age1' + 'q' * 58)
        self.write(self.c / 'destination', 'fixture:backup/test')
        self.write(self.c / 'rclone.conf', '[fixture]\ntype=s3\n')
        self.write(self.pending / 'database.tar.age', 'synthetic ciphertext')

    def write(self, p, value):
        p.write_text(value)
        p.chmod(0o600)

    def test_resume_and_idempotent_completion(self):
        e = evidence.prepare(self.b, self.c)
        self.assertEqual(evidence.verify(self.b, self.c), e)
        h = e['ciphertext']['sha256']
        self.assertTrue(e['remoteObject'].endswith('-' + h + '.tar.age'))
        evidence.complete(self.b, self.c, h)
        receipt = self.b / 'OFFSITE-VERIFIED.json'
        before = receipt.read_bytes()
        evidence.complete(self.b, self.c, h)
        self.assertEqual(receipt.read_bytes(), before)
        self.assertEqual(json.loads(before)['offsiteDecryptionRestore'], 'not_tested')

    def test_no_resume_without_intent(self):
        with self.assertRaises(FileNotFoundError):
            evidence.verify(self.b, self.c)
        self.assertFalse((self.b / 'OFFSITE-VERIFIED.json').exists())

    def test_intent_cannot_be_replaced(self):
        evidence.prepare(self.b, self.c)
        before = (self.pending / 'INTENT.json').read_bytes()
        with self.assertRaises(FileExistsError):
            evidence.prepare(self.b, self.c)
        self.assertEqual((self.pending / 'INTENT.json').read_bytes(), before)

    def test_changed_source_denied(self):
        evidence.prepare(self.b, self.c)
        self.write(self.b / 'database.dump', 'changed synthetic data')
        with self.assertRaises(ValueError):
            evidence.verify(self.b, self.c)

    def test_changed_destination_or_config_denied(self):
        evidence.prepare(self.b, self.c)
        for name, value in [('destination', 'fixture:other/path'),
                            ('rclone.conf', '[fixture]\ntype=b2\n'),
                            ('recipient', 'age1' + 'p' * 58)]:
            p = self.c / name
            old = p.read_text()
            self.write(p, value)
            with self.assertRaises(ValueError):
                evidence.verify(self.b, self.c)
            self.write(p, old)

    def test_changed_ciphertext_denied(self):
        evidence.prepare(self.b, self.c)
        self.write(self.pending / 'database.tar.age', 'different ciphertext')
        with self.assertRaises(ValueError):
            evidence.verify(self.b, self.c)

    def test_wrong_readback_does_not_create_receipt(self):
        evidence.prepare(self.b, self.c)
        with self.assertRaises(ValueError):
            evidence.complete(self.b, self.c, '0' * 64)
        self.assertFalse((self.b / 'OFFSITE-VERIFIED.json').exists())

    def test_symlink_and_public_modes_denied(self):
        p = self.pending / 'database.tar.age'
        p.chmod(0o644)
        with self.assertRaises(ValueError):
            evidence.prepare(self.b, self.c)
        p.unlink()
        p.symlink_to(self.b / 'database.dump')
        with self.assertRaises(OSError):
            evidence.prepare(self.b, self.c)

    def test_old_or_conflicting_receipt_not_overwritten(self):
        e = evidence.prepare(self.b, self.c)
        p = self.b / 'OFFSITE-VERIFIED.json'
        self.write(p, '{"scope":"legacy"}')
        with self.assertRaises(ValueError):
            evidence.complete(self.b, self.c, e['ciphertext']['sha256'])
        self.assertEqual(p.read_text(), '{"scope":"legacy"}')

if __name__ == '__main__':
    unittest.main()
