import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isDisabledProductionIntegrationPath } from './production-route-guard';

describe('production integration route boundary', () => {
  it('blocks legacy and versioned payment, KYC and AI API routes', () => {
    for (const path of [
      '/api/payments/charge', '/api/v1/payments/wallet-deposits',
      '/api/kyc/verify', '/api/v1/kyc/records', '/api/ai/generate', '/api/v1/ai/jobs',
    ]) assert.equal(isDisabledProductionIntegrationPath(path), true, path);
  });

  it('does not block readiness, health, wallet or unrelated versioned API routes', () => {
    for (const path of [
      '/api/v1/integrations/hubtel/readiness', '/api/v1/health',
      '/api/v1/wallets', '/api/v1/transactions', '/api/status',
    ]) assert.equal(isDisabledProductionIntegrationPath(path), false, path);
  });

  it('matches only whole route segments', () => {
    assert.equal(isDisabledProductionIntegrationPath('/api/v1/payments'), true);
    assert.equal(isDisabledProductionIntegrationPath('/api/v1/payments-extra'), false);
  });
});
