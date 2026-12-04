import { afterEach, beforeEach, describe, it } from 'node:test';
import { expect } from '../test-expect';
import { hubtelAdapter, type HubtelCredentials } from './hubtel';

const credentials: HubtelCredentials = {
  apiId: 'sandbox-api-id',
  apiKey: 'sandbox-api-key',
  collectionAccount: '1000000001',
  disbursementAccount: '1000000002',
  mode: 'sandbox',
};
const originalFetch = globalThis.fetch;
let calls: Array<{ url: string; init: RequestInit }> = [];

beforeEach(() => { calls = []; });
afterEach(() => { globalThis.fetch = originalFetch; });

function mockResponse(payload: unknown, status = 200) {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
}

const request = {
  purpose: 'wallet_deposit' as const,
  amount: 10.25,
  network: 'TELECEL' as const,
  phone: '0241234567',
  customerName: 'Synthetic Test Member',
  description: 'Synthetic staging collection',
};

describe('Hubtel v1 adapter contract', () => {
  it('sends collections to the v1 sandbox with API ID/API Key, GHS amount and unique client reference', async () => {
    mockResponse({ ResponseCode: '0001', Message: 'pending', Data: { TransactionId: 'hubtel-tx-1', ClientReference: 'ISUABC123' } });
    const result = await hubtelAdapter.chargeMomo(request, credentials, 'https://staging.example.test/api/payments/webhook/hubtel', 'ISUABC123');
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://developers.hubtel.com/sandbox/v1/rmp/merchantaccount/merchants/1000000001/receive/mobilemoney');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Basic ' + Buffer.from('sandbox-api-id:sandbox-api-key').toString('base64'));
    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      CustomerName: 'Synthetic Test Member',
      CustomerMsisdn: '233241234567',
      Channel: 'vodafone-gh',
      Amount: 10.25,
      PrimaryCallbackUrl: 'https://staging.example.test/api/payments/webhook/hubtel',
      Description: 'Synthetic staging collection',
      ClientReference: 'ISUABC123',
    });
    expect(result.ok).toBe(true);
    expect(result.status).toBe('processing');
    expect(result.providerReference).toBe('hubtel-tx-1');
  });

  it('sends MoMo payouts through the disbursement account and v1 field names', async () => {
    mockResponse({ ResponseCode: '0001', Data: { TransactionId: 'hubtel-payout-1' } });
    const payout = {
      purpose: 'loan_disbursement' as const,
      amount: 75,
      channel: 'momo' as const,
      phone: '0241234567',
      network: 'MTN' as const,
      recipientName: 'Synthetic Recipient',
      description: 'Synthetic payout',
    };
    const result = await hubtelAdapter.disburseMomo(payout, credentials, 'https://staging.example.test/callback', 'ISUPAY123');
    expect(calls[0].url).toBe('https://developers.hubtel.com/sandbox/v1/smp/api/merchants/1000000002/send/mobilemoney');
    expect(JSON.parse(String(calls[0].init.body))).toMatchObject({
      RecipientName: 'Synthetic Recipient',
      RecipientMsisdn: '233241234567',
      Channel: 'mtn-gh',
      Amount: 75,
      PrimaryCallbackURL: 'https://staging.example.test/callback',
      ClientReference: 'ISUPAY123',
    });
    expect(result.status).toBe('processing');
  });

  it('keeps a network timeout pending with the original ClientReference for reconciliation', async () => {
    globalThis.fetch = (async () => { throw new Error('simulated network timeout'); }) as typeof fetch;
    const result = await hubtelAdapter.chargeMomo(request, credentials, 'https://staging.example.test/callback', 'ISUABC123');
    expect(result.ok).toBe(false);
    expect(result.status).toBe('processing');
    expect(result.providerReference).toBe('ISUABC123');
    expect(result.message).toContain('same ClientReference');
  });

  it('does not treat an initiation ResponseCode 0000 without a final status as paid', async () => {
    mockResponse({ ResponseCode: '0000', Data: { TransactionId: 'hubtel-tx-1' } });
    const result = await hubtelAdapter.chargeMomo(request, credentials, 'https://staging.example.test/callback', 'ISUABC123');
    expect(result.status).toBe('processing');
  });

  it('maps supported GhIPSS bank names to Hubtel bank codes', async () => {
    mockResponse({ ResponseCode: '0001', Data: { TransactionId: 'hubtel-bank-1' } });
    const payout = {
      purpose: 'loan_disbursement' as const,
      amount: 25,
      channel: 'bank' as const,
      recipientName: 'Synthetic Recipient',
      description: 'Synthetic bank payout',
    };
    const bank = { accountName: 'Synthetic Recipient', accountNumber: '0123456789', bankName: 'GCB BANK LIMITED' };
    const result = await hubtelAdapter.disburseBank(payout, bank, credentials, 'https://staging.example.test/callback', 'ISUBANK123');
    expect(calls[0].url).toBe('https://developers.hubtel.com/sandbox/v1/smp/api/merchants/1000000002/send/bank/gh/300304');
    expect(JSON.parse(String(calls[0].init.body))).toMatchObject({
      Amount: 25, BankAccountNumber: '0123456789', BankAccountName: 'Synthetic Recipient',
      ClientReference: 'ISUBANK123',
    });
    expect(result.status).toBe('processing');
  });

  it('reconciles collections by ClientReference and preserves refunded status', async () => {
    mockResponse({ responseCode: '0000', data: { status: 'Refunded', transactionId: 'hubtel-tx-1', amount: 10.25 } });
    const result = await hubtelAdapter.verify('collection', 'ISUABC123', credentials);
    expect(calls[0].url).toBe('https://developers.hubtel.com/sandbox/v1/api-txnstatus/transactions/1000000001/status?clientReference=ISUABC123');
    expect(result.ok).toBe(true);
    expect(result.status).toBe('refunded');
  });

  it('keeps an Unpaid collection pending even when the status endpoint response code is 0000', async () => {
    mockResponse({ responseCode: '0000', data: { status: 'Unpaid', transactionId: 'hubtel-tx-1', amount: 10.25 } });
    const result = await hubtelAdapter.verify('collection', 'ISUABC123', credentials);
    expect(result.ok).toBe(true);
    expect(result.status).toBe('processing');
  });

  it('reconciles payouts through the separate send-money status service', async () => {
    mockResponse({ ResponseCode: 'success', Data: { transactionStatus: 'success', TransactionId: 'hubtel-payout-1', Amount: 75 } });
    const result = await hubtelAdapter.verify('disbursement', 'ISUPAY123', credentials);
    expect(calls[0].url).toBe('https://developers.hubtel.com/sandbox/v1/smrsc/api/merchants/1000000002/transactions/status?clientReference=ISUPAY123');
    expect(result.ok).toBe(true);
    expect(result.status).toBe('success');
  });

  it('only accepts syntactically valid callbacks and explicitly requires authenticated status re-check', () => {
    const callback = JSON.stringify({ ResponseCode: '0000', Data: { ClientReference: 'ISUABC123' } });
    const result = hubtelAdapter.verifyWebhook(callback, new Headers(), credentials);
    expect(result.valid).toBe(true);
    expect(result.reason).toContain('status re-check');
    expect(hubtelAdapter.verifyWebhook('{bad json', new Headers(), credentials).valid).toBe(false);
  });

  it('rejects non-HTTPS callbacks and malformed references before sending requests', async () => {
    mockResponse({ ResponseCode: '0001', Data: {} });
    const result = await hubtelAdapter.chargeMomo(request, credentials, 'http://insecure.example.test/callback', 'bad-reference-with-hyphen');
    expect(result.ok).toBe(false);
    expect(calls).toHaveLength(0);
  });
});
