import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POST as verify } from '../app/api/kyc/verify/route';
import { POST as ocr } from '../app/api/kyc/ocr/route';
import { POST as compare } from '../app/api/kyc/facial-compare/route';
import { GET as records, PATCH as review } from '../app/api/kyc/records/route';
for (const [name,handler] of Object.entries({verify,ocr,compare,records,review})) {
  test(`identity ${name} rejects without reading request or returning personal data`, async () => {
    const request = new Proxy({}, { get(){ throw new Error('Request data must not be read'); } });
    const response = Reflect.apply(handler, undefined, [request]);
    assert.equal(response.status,503);
    assert.equal(response.headers.get('cache-control'),'no-store');
    assert.deepEqual(await response.json(),{success:false,error:'Identity verification is not enabled for this release.'});
  });
}
