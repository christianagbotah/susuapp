import { afterEach, beforeEach, describe, it } from 'node:test';
import { expect } from './test-expect';
import { getGatewayStatus, resolveProvider } from './server-config';

const keys = [
  'HUBTEL_MODE', 'HUBTEL_API_ID', 'HUBTEL_API_KEY', 'HUBTEL_COLLECTION_ACCOUNT',
  'HUBTEL_DISBURSEMENT_ACCOUNT', 'PAYSTACK_MODE', 'PAYSTACK_SECRET_KEY',
  'PAYSTACK_PUBLIC_KEY', 'ACTIVE_PAYMENT_PROVIDER', 'NODE_ENV', 'ISUSU_ENABLE_LEGACY_LIVE_PAYMENTS',
];
const original = new Map(keys.map(key => [key, process.env[key]]));
function setEnv(key: string, value: string) { (process.env as Record<string, string | undefined>)[key] = value; }

beforeEach(() => {
  for (const key of keys) delete process.env[key];
});
afterEach(() => {
  for (const [key, value] of original) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe('server-side payment provider mode gates', () => {
  it('does not activate Hubtel when credentials exist without an explicit environment', async () => {
    process.env.HUBTEL_API_ID = 'sandbox-id';
    process.env.HUBTEL_API_KEY = 'sandbox-key';
    process.env.HUBTEL_COLLECTION_ACCOUNT = '1000000001';
    process.env.HUBTEL_DISBURSEMENT_ACCOUNT = '1000000002';
    const result = await resolveProvider('hubtel');
    expect(result.mode).toBe('simulation');
  });

  it('requires all Hubtel identifiers before enabling sandbox', async () => {
    process.env.HUBTEL_MODE = 'sandbox';
    process.env.HUBTEL_API_ID = 'sandbox-id';
    process.env.HUBTEL_API_KEY = 'sandbox-key';
    process.env.HUBTEL_COLLECTION_ACCOUNT = '1000000001';
    expect((await resolveProvider('hubtel')).mode).toBe('simulation');
    process.env.HUBTEL_DISBURSEMENT_ACCOUNT = '1000000002';
    expect((await resolveProvider('hubtel')).mode).toBe('sandbox');
  });

  it('requires Paystack mode to match the secret-key prefix', async () => {
    process.env.PAYSTACK_SECRET_KEY = 'sk_test_synthetic';
    expect((await resolveProvider('paystack')).mode).toBe('simulation');
    process.env.PAYSTACK_MODE = 'live';
    expect((await resolveProvider('paystack')).mode).toBe('simulation');
    process.env.PAYSTACK_MODE = 'sandbox';
    expect((await resolveProvider('paystack')).mode).toBe('sandbox');
    process.env.PAYSTACK_SECRET_KEY = 'sk_live_synthetic';
    expect((await resolveProvider('paystack')).mode).toBe('simulation');
  });

  it('requires a production-only opt-in before either legacy provider can be live', async () => {
    process.env.HUBTEL_MODE = 'live';
    process.env.HUBTEL_API_ID = 'live-id';
    process.env.HUBTEL_API_KEY = 'live-key';
    process.env.HUBTEL_COLLECTION_ACCOUNT = '2000000001';
    process.env.HUBTEL_DISBURSEMENT_ACCOUNT = '2000000002';
    process.env.PAYSTACK_MODE = 'live';
    process.env.PAYSTACK_SECRET_KEY = 'sk_live_synthetic';
    expect((await resolveProvider('hubtel')).mode).toBe('simulation');
    expect((await resolveProvider('paystack')).mode).toBe('simulation');

    setEnv('NODE_ENV', 'production');
    process.env.ISUSU_ENABLE_LEGACY_LIVE_PAYMENTS = '1';
    expect((await resolveProvider('hubtel')).mode).toBe('live');
    expect((await resolveProvider('paystack')).mode).toBe('live');
  });

  it('reports the effective default provider and sandbox mode to the UI', async () => {
    process.env.HUBTEL_MODE = 'sandbox';
    process.env.HUBTEL_API_ID = 'sandbox-id';
    process.env.HUBTEL_API_KEY = 'sandbox-key';
    process.env.HUBTEL_COLLECTION_ACCOUNT = '1000000001';
    process.env.HUBTEL_DISBURSEMENT_ACCOUNT = '1000000002';
    const status = await getGatewayStatus();
    expect(status.activeProvider).toBe('hubtel');
    expect(status.activeMode).toBe('sandbox');
    expect(status.hubtel.configured).toBe(true);
  });
});
