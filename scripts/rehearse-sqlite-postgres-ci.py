"""Cross-engine transfer rehearsal for the disposable, synthetic GitHub CI fixture.
No production database URLs are accepted. The target must be an empty CI database
with the versioned PostgreSQL schema already applied. Never print row content.
"""
import datetime as dt
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess


def identifier(value):
    if not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*',value):
        raise ValueError('Unexpected identifier')
    return '"'+value+'"'


def normalized(value, kind, source):
    if value is None:
        return None
    if kind=='DATETIME':
        if source:
            if type(value) is not int:
                raise ValueError('Expected Prisma SQLite epoch milliseconds')
            value=dt.datetime(1970,1,1)+dt.timedelta(milliseconds=value)
        else:
            value=dt.datetime.fromisoformat(value)
        return value.isoformat(timespec='milliseconds')
    if kind=='BOOLEAN':
        if source and (type(value) is not int or value not in (0,1)):
            raise ValueError('Invalid SQLite boolean')
        if not source and type(value) is not bool:
            raise ValueError('Invalid PostgreSQL boolean')
        return bool(value)
    if kind=='INTEGER':
        if type(value) is not int or not -(2**31)<=value<2**31:
            raise ValueError('Invalid integer')
        return value
    if kind=='REAL':
        if type(value) not in (int,float):
            raise ValueError('Invalid floating-point value')
        return float(value)
    if kind=='TEXT' and isinstance(value,str):
        return value
    raise ValueError('Unexpected column type or value')


def csv_cell(value):
    if value is None:
        return r'\N'
    if isinstance(value,bool):
        value='true' if value else 'false'
    return '"'+str(value).replace('"','""')+'"'


def canonical(rows):
    return sorted(json.dumps(row,sort_keys=True,ensure_ascii=False,allow_nan=False) for row in rows)


def main():
    container=os.environ.get('ISUSU_POSTGRES_CI_CONTAINER','')
    root=Path(os.environ['RUNNER_TEMP']).resolve()
    fixture=(root/'cross-engine-fixture'/'isusu-preview.db').resolve()
    if os.environ.get('CI')!='true' or os.environ.get('GITHUB_ACTIONS')!='true' or not re.fullmatch(r'[0-9a-f]{12,64}',container) or not fixture.is_file() or not fixture.is_relative_to(root):
        raise SystemExit('Requires the isolated GitHub CI fixture')
    command=['docker','exec','-i',container,'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','isusu_ci','-d','isusu_ci_transfer']
    def query(sql,payload=None):
        return subprocess.run(command+['-c',sql],input=payload,text=True,capture_output=True,check=True).stdout.strip()
    with sqlite3.connect(f'file:{fixture}?mode=ro',uri=True) as src:
        if src.execute('pragma integrity_check').fetchone()!=('ok',) or src.execute('pragma foreign_key_check').fetchall():
            raise SystemExit('Source fixture integrity failed')
        tables={r[0] for r in src.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")}
        pg_tables=set(json.loads(query("SELECT coalesce(json_agg(tablename),'[]'::json) FROM pg_tables WHERE schemaname='public' AND tablename<>'_prisma_migrations'")))
        if not tables or tables!=pg_tables:
            raise SystemExit('Cross-engine table sets differ')
        parents={t:{r[2] for r in src.execute(f'pragma foreign_key_list({identifier(t)})')} for t in tables}
        ordered=[]
        while len(ordered)<len(tables):
            ready=sorted(t for t in tables-set(ordered) if parents[t]<=set(ordered))
            if not ready:
                raise SystemExit('Unsupported cyclic foreign-key dependency')
            ordered.extend(ready)
        total=0
        for t in ordered:
            name=identifier(t)
            columns={r[1]:r[2] for r in src.execute(f'pragma table_info({name})')}
            pg_columns=set(json.loads(query("SELECT coalesce(json_agg(column_name),'[]'::json) FROM information_schema.columns WHERE table_schema='public' AND table_name='"+t+"'")))
            if set(columns)!=pg_columns or query(f'SELECT count(*) FROM public.{name}')!='0':
                raise SystemExit('Target must match schema and contain no domain records')
            field_list=','.join(identifier(c) for c in columns)
            rows=[dict(zip(columns,(normalized(v,k,True) for v,k in zip(row,columns.values())))) for row in src.execute(f'SELECT {field_list} FROM {name}')]
            if rows:
                data=''.join(','.join(csv_cell(row[c]) for c in columns)+'\n' for row in rows)
                query(f"COPY public.{name} ({field_list}) FROM STDIN WITH (FORMAT csv, NULL '\\N')",data)
            restored=json.loads(query(f"SELECT coalesce(json_agg(t),'[]'::json) FROM public.{name} t"))
            actual=[{c:normalized(row[c],k,False) for c,k in columns.items()} for row in restored]
            if canonical(actual)!=canonical(rows):
                raise SystemExit('Cross-engine data mismatch in '+t)
            total+=len(rows)
        print(f'Cross-engine synthetic transfer verified: {len(ordered)} tables, {total} records, all fields matched with foreign keys enforced')


if __name__=='__main__':
    main()
