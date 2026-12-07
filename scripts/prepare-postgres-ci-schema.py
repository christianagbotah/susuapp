"""Generate a disposable PostgreSQL CI schema; never connects to a database."""
import argparse
import re
from pathlib import Path

def postgres_schema(source: str) -> str:
    pattern = r'(?m)^(\s*provider\s*=\s*)"sqlite"\s*$'
    result, count = re.subn(pattern, r'\1"postgresql"', source)
    if count != 1:
        raise ValueError("Expected exactly one SQLite datasource provider")
    return result

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.source.resolve() == args.output.resolve() or args.output.name != "schema.postgresql.ci.prisma":
        parser.error("Output must be a distinct CI-only schema.postgresql.ci.prisma file")
    args.output.write_text(postgres_schema(args.source.read_text()))
