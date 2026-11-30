import {test} from 'node:test';
import assert from 'node:assert/strict';
import {plans} from '../../src/lib/saas/catalog';
import {renderStorefront,renderPackage,renderInfo} from './render';

test('storefront contains every exact proposed catalog price and independent package route',()=>{
  const html=renderStorefront();
  for(const p of plans){
    assert.ok(html.includes(`/subscribe/${p.id}/`));
    assert.ok(html.includes(p.monthlyP===null?'Custom':`₵${(p.monthlyP/100).toLocaleString('en-GH',{minimumFractionDigits:2,maximumFractionDigits:2})}`));
  }
  assert.ok(html.includes('Registration and payment are not enabled'));
});
test('all package and account pages are inert and avoid unverified payment or download claims',()=>{
  for(const html of [renderStorefront(),...plans.map(p=>renderPackage(p.id)),...(['demo','downloads','account'] as const).map(renderInfo)]){
    assert.doesNotMatch(html,/<form|<script|<input|<iframe/);
    assert.ok(html.includes('noindex,nofollow'));
    assert.ok(html.includes("form-action 'none'"));
  }
  assert.ok(renderPackage('starter').includes('Checkout not available yet'));
  assert.throws(()=>renderPackage('unknown'));
});
test('only the downloads page links to the exact distribution status endpoint, not an installer',()=>{
  const status='https://dist.lightworldtech.com/downloads/isusupro/manifest.json';
  const html=renderInfo('downloads');
  assert.deepEqual(html.match(/https?:\/\/[^"\s]+/g),[status]);
  assert.ok(html.includes('No commercial installation files are available yet'));
  assert.ok(html.includes('Linux'));
  for(const other of [renderStorefront(),...plans.map(p=>renderPackage(p.id)),renderInfo('account')]) assert.doesNotMatch(other,/https?:\/\//);
});

test('demo page links only to permanent synthetic demo',()=>{
  assert.deepEqual(renderInfo('demo').match(/https?:\/\/[^"\s]+/g),['https://isusu-demo.lightworldtech.com/']);
});
