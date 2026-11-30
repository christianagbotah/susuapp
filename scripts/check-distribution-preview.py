#!/usr/bin/env python3
"""Verify the current *unpublished* distribution boundary; never publish files."""
import json
import ssl
from http.client import HTTPSConnection

HOST = 'dist.lightworldtech.com'
MANIFEST = '/downloads/isusupro/manifest.json'
MAX_BYTES = 4096
EXPECTED = {'schemaVersion': 1, 'product': 'isusupro', 'channel': 'commercial', 'status': 'not_published', 'releases': []}


def validate_manifest(body, content_type):
    if len(body) > MAX_BYTES or content_type.split(';', 1)[0].strip().lower() != 'application/json':
        raise ValueError('Unexpected manifest size or content type')
    def unique_keys(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError('Duplicate manifest key')
            result[key] = value
        return result
    parsed = json.loads(body, object_pairs_hook=unique_keys)
    if type(parsed) is not dict or type(parsed.get('schemaVersion')) is not int or parsed != EXPECTED:
        raise ValueError('Unexpected commercial publication state')


def request(method, path):
    connection = HTTPSConnection(HOST, timeout=10, context=ssl.create_default_context())
    try:
        connection.request(method, path, headers={'Cache-Control': 'no-cache', 'Accept-Encoding': 'identity'})
        response = connection.getresponse()
        return response.status, response.getheader('Content-Type', ''), response.getheader('Cache-Control', ''), response.read(MAX_BYTES + 1)
    finally:
        connection.close()


def verify(fetch=request):
    status, content_type, cache, body = fetch('GET', MANIFEST)
    if status != 200 or 'no-store' not in {part.strip().lower() for part in cache.split(',')}:
        raise ValueError('Manifest unavailable or cache policy unexpected')
    validate_manifest(body, content_type)
    for path in ('/updates/', '/downloads/isusupro/', '/downloads/isusupro/desktop/windows/', '/downloads/isusupro/desktop/macos/', '/downloads/isusupro/desktop/linux/', '/downloads/isusupro/mobile/android/', '/downloads/isusupro/mobile/ios/', '/downloads/isusupro/desktop/windows/unpublished.exe'):
        if fetch('GET', path)[0] != 404:
            raise ValueError('Unpublished path unexpectedly accessible')
    if fetch('POST', MANIFEST)[0] != 405:
        raise ValueError('Distribution mutation boundary unexpected')
    if fetch('GET', '/')[0] != 200:
        raise ValueError('Distribution landing unavailable')


if __name__ == '__main__':
    try:
        verify()
    except (OSError, ValueError, ssl.SSLError):
        raise SystemExit('Distribution preview verification failed')
    print('Distribution preview verified: TLS, empty manifest, no-store, unpublished paths denied, POST denied')
