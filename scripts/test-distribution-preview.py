import importlib.util
import json
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('check', Path(__file__).with_name('check-distribution-preview.py'))
check = importlib.util.module_from_spec(spec)
spec.loader.exec_module(check)

class PreviewTests(unittest.TestCase):
    def test_manifest(self):
        check.validate_manifest(json.dumps(check.EXPECTED).encode(), 'application/json; charset=utf-8')
        for body in (b'{}', b'{"schemaVersion":1,"schemaVersion":1}', json.dumps({**check.EXPECTED, 'schemaVersion': True}).encode(), json.dumps({**check.EXPECTED, 'releases': ['unsigned.exe']}).encode(), b' '*4097):
            with self.assertRaises(ValueError): check.validate_manifest(body, 'application/json')
        with self.assertRaises(ValueError): check.validate_manifest(json.dumps(check.EXPECTED).encode(), 'text/html')

    def test_boundaries(self):
        def fetch(method, path):
            if method == 'POST': return 405, '', '', b''
            if path == check.MANIFEST: return 200, 'application/json', 'no-store', json.dumps(check.EXPECTED).encode()
            return (200 if path == '/' else 404), '', '', b''
        check.verify(fetch)
        for method, path, response in [('GET', check.MANIFEST, (302, '', '', b'')), ('GET', check.MANIFEST, (200, 'application/json', 'public', json.dumps(check.EXPECTED).encode())), ('GET', '/updates/', (200, '', '', b'')), ('POST', check.MANIFEST, (200, '', '', b''))]:
            with self.assertRaises(ValueError): check.verify(lambda m,p: response if (m,p)==(method,path) else fetch(m,p))

if __name__ == '__main__': unittest.main()
