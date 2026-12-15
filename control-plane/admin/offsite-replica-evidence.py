"""Private immutable off-site replication intent; no network operations."""
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys
import tempfile

SOURCE = ('database.dump', 'inventory.txt', 'SHA256SUMS', 'BACKUP-VERIFIED.json')
CONFIG = ('recipient', 'destination', 'rclone.conf')
BACKUP = re.compile(r'backup-[0-9]{8}T[0-9]{6}Z-[A-Za-z0-9]{6}')
DEST = re.compile(r'[a-zA-Z0-9_-]+:[a-zA-Z0-9_-]+(/[a-zA-Z0-9_-]+)*')

def directory(path):
    p = Path(path)
    s = p.lstat()
    if p.resolve() != p or not stat.S_ISDIR(s.st_mode) or s.st_uid != os.geteuid() or stat.S_IMODE(s.st_mode) != 0o700:
        raise ValueError('Unsafe private directory')
    return p

def protected_open(path):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        s = os.fstat(fd)
        if not stat.S_ISREG(s.st_mode) or s.st_uid != os.geteuid() or stat.S_IMODE(s.st_mode) != 0o600 or s.st_nlink != 1 or s.st_size < 1:
            raise ValueError('Unsafe private evidence')
        return os.fdopen(fd, 'rb')
    except Exception:
        os.close(fd)
        raise

def digest(path):
    h = hashlib.sha256()
    with protected_open(path) as f:
        size = os.fstat(f.fileno()).st_size
        for block in iter(lambda: f.read(1024 * 1024), b''):
            h.update(block)
        if f.tell() != size:
            raise ValueError('Evidence size changed')
    return {'sha256': h.hexdigest(), 'bytes': size}

def read_json(path):
    with protected_open(path) as f:
        return json.load(f)

def write_once(path, value):
    # Publish a fully written, durable receipt without replacing existing evidence.
    fd, name = tempfile.mkstemp(prefix='.receipt-', dir=path.parent)
    try:
        with os.fdopen(fd, 'w') as f:
            json.dump(value, f, sort_keys=True, indent=2)
            f.write('\n')
            f.flush()
            os.fsync(f.fileno())
        os.link(name, path)
    finally:
        os.unlink(name)
    fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)

def snapshot(backup, config):
    b, c = directory(backup), directory(config)
    if not BACKUP.fullmatch(b.name):
        raise ValueError('Invalid backup identity')
    pending = directory(b / 'offsite-pending')
    with protected_open(c / 'destination') as f:
        destination = f.read(4097).decode().strip()
    if not DEST.fullmatch(destination):
        raise ValueError('Invalid remote destination')
    with protected_open(c / 'recipient') as f:
        recipient = f.read(4097).decode().strip()
    if not re.fullmatch(r'age1[0-9a-z]{58}', recipient):
        raise ValueError('Invalid encryption recipient')
    ciphertext = digest(pending / 'database.tar.age')
    return {
        'version': 1, 'backup': b.name,
        'source': {n: digest(b / n) for n in SOURCE},
        'configuration': {n: digest(c / n) for n in CONFIG},
        'ciphertext': ciphertext,
        'remoteObject': destination + '/' + b.name + '-' + ciphertext['sha256'] + '.tar.age'
    }

def prepare(backup, config):
    b = directory(backup)
    evidence = snapshot(b, config)
    with protected_open(b / 'offsite-pending' / 'database.tar.age') as f:
        os.fsync(f.fileno())
    write_once(b / 'offsite-pending' / 'INTENT.json', evidence)
    return evidence

def verify(backup, config):
    b = directory(backup)
    evidence = snapshot(b, config)
    if read_json(b / 'offsite-pending' / 'INTENT.json') != evidence:
        raise ValueError('Replication intent changed; independent review required')
    return evidence

def complete(backup, config, remote_hash):
    b = directory(backup)
    e = verify(b, config)
    if remote_hash != e['ciphertext']['sha256']:
        raise ValueError('Remote ciphertext differs')
    receipt = {
        'scope': 'encrypted_offsite_replica',
        'intentVersion': 1,
        'intentSha256': digest(b / 'offsite-pending' / 'INTENT.json')['sha256'],
        'ciphertextSha256': remote_hash,
        'ciphertextBytes': e['ciphertext']['bytes'],
        'remoteObject': e['remoteObject'],
        'remoteReadback': 'verified',
        'offsiteDecryptionRestore': 'not_tested'
    }
    path = b / 'OFFSITE-VERIFIED.json'
    if path.exists() or path.is_symlink():
        existing = read_json(path)
        if any(existing.get(k) != v for k, v in receipt.items()):
            raise ValueError('Existing receipt differs; independent review required')
        return
    receipt['verifiedAt'] = datetime.datetime.now(datetime.timezone.utc).isoformat()
    write_once(path, receipt)

def main():
    try:
        mode, b, c, *args = sys.argv[1:]
        if mode == 'prepare' and not args:
            prepare(Path(b), Path(c))
        elif mode == 'verify' and not args:
            print(verify(Path(b), Path(c))['ciphertext']['sha256'])
        elif mode == 'complete' and len(args) == 1:
            complete(Path(b), Path(c), args[0])
        else:
            raise ValueError('Invalid invocation')
    except Exception:
        print('Off-site evidence not verified; preserve private attempt for independent review.', file=sys.stderr)
        return 1
    return 0

if __name__ == '__main__':
    sys.exit(main())
