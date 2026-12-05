import { afterEach, beforeEach, describe, it } from 'node:test';
import { expect } from './test-expect';
import { chargeMomo, handleWebhook, verifyIntent } from './gateway';
import { resolveProvider } from './server-config';
import { updateIntent } from './ledger';

const originalFetch = globalThis.fetch;
const envKeys = ['HUBTEL_MODE', 'HUBTEL_API_ID', 'HUBTEL_API_KEY', 'HUBTEL_COLLECTION_ACCOUNT', 'HUBTEL_DISBURSEMENT_ACCOUNT', 'PAYSTACK_MODE', 'PAYSTACK_SECRET_KEY', 'NODE_ENV', 'ISUSU_ENABLE_LEGACY_LIVE_PAYMENTS'];
const originalEnv = new Map(envKeys.map(key => [key, process.env[key]]));
let calls: Array<{ url: string; init: RequestInit }> = [];
let responses: Array<{ body: unknown; status?: number }> = [];

function setEnv(key: string, value: string) { (process.env as Record<string, string | undefined>)[key] = value; }
function setupSandbox() {
  process.env.HUBTEL_MODE = 'sandbox';
  process.env.HUBTEL_API_ID = 'sandbox-api-id';
  process.env.HUBTEL_API_KEY = 'sandbox-api-key';
  process.env.HUBTEL_COLLECTION_ACCOUNT = '1000000001';
  process.env.HUBTEL_DISBURSEMENT_ACCOUNT = '1000000002';
}
function mockResponses(...items: Array<{ body: unknown; status?: number }>) {
  responses = [...items];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    const next = responses.shift();
    if (!next) throw new Error('Unexpected provider request');
    return new Response(JSON.stringify(next.body), {
      status: next.status ?? 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
}
function collectionCallback(reference: string) {
  return JSON.stringify({ ResponseCode: '0000', Data: { ClientReference: reference, Status: 'Paid' } });
}
const request = {
  purpose: 'wallet_deposit' as const,
  amount: 10.25,
  network: 'MTN' as const,
  phone: '0241234567',
  customerName: 'Synthetic Test Member',
  description: 'Synthetic gateway integration test',
};

beforeEach(() => {
  calls = [];
  responses = [];
  setupSandbox();
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const [key, value] of originalEnv) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe('payment gateway provider reconciliation', () => {
  it('keeps Hubtel pending until authenticated status is rechecked, then settles once', async () => {
    mockResponses(
      { body: { ResponseCode: '0001', Data: { TransactionId: 'hubtel-tx-1' } } },
      { body: { ResponseCode: '0000', Data: { Status: 'Paid', TransactionId: 'hubtel-tx-1', Amount: 10.25 } } },
    );
    const intent = await chargeMomo(request, { provider: 'hubtel', origin: 'https://staging.example.test' });
    expect(intent.mode).toBe('sandbox');
    expect(intent.status).toBe('processing');
    expect(calls).toHaveLength(1);

    const earlyPoll = await verifyIntent(intent.reference);
    expect(earlyPoll?.status).toBe('processing');
    expect(calls).toHaveLength(1);

    // Explicitly use the fee-free synthetic fixture; legacy default fee quotes are not collected by the adapter.
    updateIntent(intent.reference,{fee:0,total:intent.amount});
    const callback = await handleWebhook('hubtel', collectionCallback(intent.reference), new Headers());
    expect(callback.matched).toBe(true);
    expect(calls).toHaveLength(2);
    expect(calls[1].url).toContain('clientReference=' + intent.reference);

    const settled = await verifyIntent(intent.reference);
    expect(settled?.status).toBe('success');
    expect(calls).toHaveLength(2);

    const duplicate = await handleWebhook('hubtel', collectionCallback(intent.reference), new Headers());
    expect(duplicate.reason).toBe('intent already terminal');
    const latePending = JSON.stringify({ ResponseCode: '0001', Data: { ClientReference: intent.reference, Status: 'Unpaid' } });
    const outOfOrder = await handleWebhook('hubtel', latePending, new Headers());
    expect(outOfOrder.reason).toBe('intent already terminal');
    expect(calls).toHaveLength(2);
  });

  it('uses the five-minute lost-callback status fallback and rate-limits repeated checks', async () => {
    mockResponses(
      { body: { ResponseCode: '0001', Data: { TransactionId: 'hubtel-tx-3' } } },
      { body: { ResponseCode: '0000', Data: { Status: 'Unpaid', TransactionId: 'hubtel-tx-3', Amount: 10.25 } } },
    );
    const intent = await chargeMomo(request, { provider: 'hubtel', origin: 'https://staging.example.test' });
    updateIntent(intent.reference, { createdAt: new Date(Date.now() - 6 * 60_000).toISOString() });
    const firstCheck = await verifyIntent(intent.reference);
    expect(firstCheck?.status).toBe('processing');
    expect(firstCheck?.lastProviderCheckAt).toBeDefined();
    expect(calls).toHaveLength(2);
    const repeatedCheck = await verifyIntent(intent.reference);
    expect(repeatedCheck?.status).toBe('processing');
    expect(calls).toHaveLength(2);
  });

  it('never activates legacy live rails in development or without the explicit production gate', async () => {
    setEnv('NODE_ENV', 'development');
    process.env.HUBTEL_MODE = 'live';
    process.env.HUBTEL_API_ID = 'live-id';
    process.env.HUBTEL_API_KEY = 'live-key';
    process.env.HUBTEL_COLLECTION_ACCOUNT = '2000000001';
    process.env.HUBTEL_DISBURSEMENT_ACCOUNT = '2000000002';
    expect((await resolveProvider('hubtel')).mode).toBe('simulation');

    process.env.PAYSTACK_MODE = 'live';
    process.env.PAYSTACK_SECRET_KEY = 'sk_live_synthetic';
    expect((await resolveProvider('paystack')).mode).toBe('simulation');

    setEnv('NODE_ENV', 'production');
    expect((await resolveProvider('hubtel')).mode).toBe('simulation');
    expect((await resolveProvider('paystack')).mode).toBe('simulation');
  });

  it('withholds success for ambiguous status, foreign transaction, and fractional pesewas', async () => {
    for(const data of [
      {Status:'Unrecognized',TransactionId:'strict-qa-tx',Amount:10.25},
      {Status:'Paid',TransactionId:'foreign-qa-tx',Amount:10.25},
      {Status:'Paid',TransactionId:'strict-qa-tx',Amount:10.251},
      {Status:'Paid',TransactionId:'strict-qa-tx',Amount:10.25,Currency:'USD'},
      {Status:'Paid',Amount:10.25},
    ]){
      mockResponses({body:{ResponseCode:'0001',Data:{TransactionId:'strict-qa-tx'}}},{body:{ResponseCode:'0000',Data:data}});
      const intent=await chargeMomo(request,{provider:'hubtel',origin:'https://staging.example.test'});
      updateIntent(intent.reference,{fee:0,total:intent.amount});
      await handleWebhook('hubtel',collectionCallback(intent.reference),new Headers());
      expect((await verifyIntent(intent.reference))?.status).toBe('processing');
    }
  });

  it('rejects a callback that merely contains an existing reference', async()=>{
    mockResponses({body:{ResponseCode:'0001',Data:{TransactionId:'strict-callback-tx'}}});
    const intent=await chargeMomo(request,{provider:'hubtel',origin:'https://staging.example.test'});
    const r=await handleWebhook('hubtel',collectionCallback(intent.reference+'FOREIGN'),new Headers());
    expect(r.matched).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it('never treats a provider initiation success as verified settlement',async()=>{
    mockResponses({body:{ResponseCode:'0000',Data:{Status:'Paid',TransactionId:'strict-init-tx',Amount:10.25}}});
    const intent=await chargeMomo(request,{provider:'hubtel',origin:'https://staging.example.test'});
    expect(intent.status).toBe('processing');
  });

  it('withholds settlement when a legacy fee quote was not collected',async()=>{
    mockResponses({body:{ResponseCode:'0001',Data:{TransactionId:'strict-fee-tx'}}},{body:{ResponseCode:'0000',Data:{Status:'Paid',TransactionId:'strict-fee-tx',Amount:10.25}}});
    const intent=await chargeMomo(request,{provider:'hubtel',origin:'https://staging.example.test'});
    updateIntent(intent.reference,{fee:0.50,total:10.75});
    const r=await handleWebhook('hubtel',collectionCallback(intent.reference),new Headers());
    expect(r.reason).toContain('amount');
    expect((await verifyIntent(intent.reference))?.status).toBe('processing');
  });

  it('withholds settlement when the authenticated provider amount differs from the intent', async () => {
    mockResponses(
      { body: { ResponseCode: '0001', Data: { TransactionId: 'hubtel-tx-2' } } },
      { body: { ResponseCode: '0000', Data: { Status: 'Paid', TransactionId: 'hubtel-tx-2', Amount: 99 } } },
    );
    const intent = await chargeMomo(request, { provider: 'hubtel', origin: 'https://staging.example.test' });
    updateIntent(intent.reference,{fee:0,total:intent.amount});
    const callback = await handleWebhook('hubtel', collectionCallback(intent.reference), new Headers());
    expect(callback.matched).toBe(true);
    expect(callback.reason).toContain('amount');
    const unchanged = await verifyIntent(intent.reference);
    expect(unchanged?.status).toBe('processing');
    expect(calls).toHaveLength(2);
  });
});
