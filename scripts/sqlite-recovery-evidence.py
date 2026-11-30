#!/usr/bin/env python3
"""Read-only verification of a SQLite backup or additive migration.
Compare exact original values including duplicate rows, without printing data or hashes.
"""
import argparse
import hashlib
import json
import sqlite3
from pathlib import Path


def ident(name):
    return '"' + name.replace('"', '""') + '"'


def connect(path):
    return sqlite3.connect(Path(path).resolve(strict=True).as_uri() + '?mode=ro', uri=True)


def tables(db):
    return {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")}


def columns(db, table):
    return [r[1] for r in db.execute('PRAGMA table_info(' + ident(table) + ')')]


def encoded(value):
    if value is None:
        return ['null', None]
    if isinstance(value, bytes):
        return ['blob', value.hex()]
    if isinstance(value, int):
        return ['integer', str(value)]
    if isinstance(value, float):
        return ['real', value.hex()]
    return ['text', value]


def fingerprint(db, table, cols):
    # Sort canonical row hashes, preserving multiplicity and avoiding disclosure.
    fields = ','.join(map(ident, cols))
    row_hashes = []
    for row in db.execute('SELECT ' + fields + ' FROM ' + ident(table)):
        payload = json.dumps([encoded(v) for v in row], ensure_ascii=True, separators=(',', ':')).encode()
        row_hashes.append(hashlib.sha256(payload).digest())
    digest = hashlib.sha256()
    for h in sorted(row_hashes):
        digest.update(h)
    return len(row_hashes), digest.digest()


def verify(source, target, additive=False):
    if Path(source).resolve() == Path(target).resolve():
        raise ValueError('Independent recovery copy required')
    with connect(source) as old, connect(target) as new:
        for db in (old, new):
            db.execute('BEGIN')
            if db.execute('PRAGMA integrity_check').fetchall() != [('ok',)] or db.execute('PRAGMA foreign_key_check').fetchone() is not None:
                raise ValueError('Database integrity or foreign-key verification failed')
        before, after = tables(old), tables(new)
        if not before or not before <= after or (not additive and before != after):
            raise ValueError('Table inventory differs')
        total = 0
        for table in sorted(before):
            cols = columns(old, table)
            target_cols = columns(new, table)
            if not set(cols) <= set(target_cols) or (not additive and cols != target_cols):
                raise ValueError('Column inventory differs')
            first, second = fingerprint(old, table, cols), fingerprint(new, table, cols)
            if first != second:
                raise ValueError('Original record values differ')
            total += first[0]
        if not additive:
            schema = "SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name"
            if old.execute(schema).fetchall() != new.execute(schema).fetchall():
                raise ValueError('Schema definitions differ')
        return len(before), total


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source')
    parser.add_argument('target')
    parser.add_argument('--additive', action='store_true')
    args = parser.parse_args()
    try:
        count, _ = verify(args.source, args.target, args.additive)
    except (ValueError, OSError, sqlite3.Error):
        raise SystemExit('Recovery evidence verification failed; no row data disclosed') from None
    print(f'Recovery evidence verified: {count} original tables, exact original values preserved')
