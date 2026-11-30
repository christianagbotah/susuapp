import importlib.util
import sqlite3
import tempfile
import unittest
from pathlib import Path

spec=importlib.util.spec_from_file_location('evidence',Path(__file__).with_name('sqlite-recovery-evidence.py'))
evidence=importlib.util.module_from_spec(spec)
spec.loader.exec_module(evidence)

class RecoveryEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.source=Path(self.tmp.name)/'source.db'
        self.target=Path(self.tmp.name)/'target.db'
        with sqlite3.connect(self.source) as db:
            db.execute('CREATE TABLE sample (id INTEGER PRIMARY KEY, value TEXT, raw BLOB)')
            db.executemany('INSERT INTO sample VALUES (?,?,?)',[(1,'test',b'\x00'),(2,None,b'\xff')])
            db.execute('CREATE TABLE duplicate (value TEXT)')
            db.executemany('INSERT INTO duplicate VALUES (?)',[('a',),('a',)])
        with sqlite3.connect(self.source) as db, sqlite3.connect(self.target) as backup:
            db.backup(backup)
    def test_exact_backup(self):
        self.assertEqual(evidence.verify(self.source,self.target),(2,4))
    def test_equal_counts_do_not_hide_mutation(self):
        with sqlite3.connect(self.target) as db: db.execute("UPDATE sample SET value='changed' WHERE id=1")
        with self.assertRaises(ValueError): evidence.verify(self.source,self.target,True)
    def test_additive_migration(self):
        with sqlite3.connect(self.target) as db:
            db.execute('ALTER TABLE sample ADD COLUMN note TEXT')
            db.execute('CREATE TABLE added (id INTEGER)')
        self.assertEqual(evidence.verify(self.source,self.target,True),(2,4))
        with self.assertRaises(ValueError): evidence.verify(self.source,self.target)
    def test_duplicate_multiplicity(self):
        with sqlite3.connect(self.target) as db: db.execute("UPDATE duplicate SET value='b' WHERE rowid=1")
        with self.assertRaises(ValueError): evidence.verify(self.source,self.target,True)
    def test_same_path_rejected(self):
        with self.assertRaises(ValueError): evidence.verify(self.source,self.source)
if __name__=='__main__': unittest.main()
