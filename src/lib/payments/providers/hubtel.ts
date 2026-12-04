/**
 * iSusuPro Hubtel v1 adapter.
 * Contracts revalidated against Hubtel's 27 Nov 2026 v1 OpenAPI specification.
 * Callbacks are notifications only: gateway.ts must re-query authenticated status
 * before any payment state can become terminal.
 */
import type {
  BankDisbursementDetails, DisbursementRequest, MomoChargeRequest,
  MomoNetwork, PaymentStatus, ProviderResult,
} from '../types';
import { normalizeGhanaPhone } from '../types';

export interface HubtelCredentials {
  apiId: string;
  apiKey: string;
  collectionAccount: string;
  disbursementAccount: string;
  mode: 'live' | 'sandbox';
}

type Service = 'rmp' | 'smp' | 'api-txnstatus' | 'smrsc';
type RequestResult = { ok: boolean; status: number; json: any };

const SANDBOX_ROOT = 'https://developers.hubtel.com/sandbox/v1';
const LIVE_HOSTS: Record<Service, string> = {
  rmp: 'https://rmp.hubtel.com',
  smp: 'https://smp.hubtel.com',
  'api-txnstatus': 'https://api-txnstatus.hubtel.com',
  smrsc: 'https://smrsc.hubtel.com',
};
const REQUEST_TIMEOUT_MS = 12_000;
const CHANNELS: Record<MomoNetwork, string> = {
  MTN: 'mtn-gh',
  TELECEL: 'vodafone-gh',
  AT: 'tigo-gh',
};
const HUBTEL_BANK_CODES: Record<string, string> = {
  'STANDARD CHARTERED BANK': '300302',
  'ABSA BANK GHANA LIMITED': '300303',
  'GCB BANK LIMITED': '300304',
  'NATIONAL INVESTMENT BANK': '300305',
  'ARB APEX BANK LIMITED': '300306',
  'AGRICULTURAL DEVELOPMENT BANK': '300307',
  'UNIVERSAL MERCHANT BANK': '300309',
  'REPUBLIC BANK LIMITED': '300310',
  'ZENITH BANK GHANA LTD': '300311',
  'ECOBANK GHANA LTD': '300312',
  'CAL BANK LIMITED': '300313',
  'FIRST ATLANTIC BANK': '300316',
  'PRUDENTIAL BANK LTD': '300317',
  'STANBIC BANK': '300318',
  'FIRST BANK OF NIGERIA': '300319',
  'BANK OF AFRICA': '300320',
  'GUARANTY TRUST BANK': '300322',
  'FIDELITY BANK LIMITED': '300323',
  'SAHEL SAHARA BANK BSIC': '300324',
  'UNITED BANK OF AFRICA': '300325',
  'ACCESS BANK LTD': '300329',
  'CONSOLIDATED BANK GHANA': '300331',
  'FIRST NATIONAL BANK': '300334',
  'GHL BANK': '300362',
};

function basicAuth(creds: HubtelCredentials): string {
  return 'Basic ' + Buffer.from(creds.apiId + ':' + creds.apiKey).toString('base64');
}

function endpoint(service: Service, path: string, creds: HubtelCredentials): string {
  if (creds.mode === 'sandbox') return SANDBOX_ROOT + '/' + service + path;
  return LIVE_HOSTS[service] + path;
}

async function request(
  service: Service,
  path: string,
  creds: HubtelCredentials,
  options: { method?: 'GET' | 'POST'; body?: Record<string, unknown>; query?: Record<string, string> } = {},
): Promise<RequestResult> {
  const url = new URL(endpoint(service, path, creds));
  for (const [key, value] of Object.entries(options.query ?? {})) url.searchParams.set(key, value);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url.toString(), {
      method: options.method ?? 'GET',
      headers: {
        Authorization: basicAuth(creds),
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
    let json: any = null;
    try { json = await response.json(); } catch { json = null; }
    return { ok: response.ok, status: response.status, json };
  } catch (error) {
    return { ok: false, status: 0, json: { message: error instanceof Error ? error.message : 'Network error' } };
  } finally {
    clearTimeout(timer);
  }
}

function clientReferenceIsValid(reference: string): boolean {
  return /^[A-Za-z0-9]{1,36}$/.test(reference);
}

function callbackIsHttps(callbackUrl: string): boolean {
  try { return new URL(callbackUrl).protocol === 'https:'; } catch { return false; }
}

function internationalPhone(input: string): string | null {
  const local = normalizeGhanaPhone(input);
  return local ? '233' + local.slice(1) : null;
}

function validAmount(amount: number): number | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const rounded = Math.round(amount * 100) / 100;
  return Math.abs(rounded - amount) < 0.000001 ? rounded : null;
}

function mapStatus(value: unknown, responseCode?: unknown): PaymentStatus {
  const status = String(value ?? '').toLowerCase();
  const code = String(responseCode ?? '').toUpperCase();
  if (status === 'refunded') return 'refunded';
  if (status === 'unpaid' || ['pending', 'processing', 'queued'].includes(status)) return 'processing';
  if (['success', 'successful', 'paid', 'completed', 'delivered'].includes(status) || code === '0000' || code === 'SUCCESS') return 'success';
  if (['failed', 'declined', 'rejected', 'error'].includes(status) || ['2001', '3050', '4000', '4070', '4075', '4101', '4103', '5000'].includes(code)) return 'failed';
  if (['cancelled', 'canceled', 'expired', 'timeout'].includes(status)) return 'cancelled';
  return 'processing';
}

function responseAccepted(result: RequestResult): boolean {
  if (!result.ok) return false;
  const code = String(result.json?.ResponseCode ?? result.json?.responseCode ?? '').toUpperCase();
  return code === '0000' || code === '0001' || code === 'SUCCESS';
}

function inconclusive(result: RequestResult): boolean {
  const code = String(result.json?.ResponseCode ?? result.json?.responseCode ?? '').toUpperCase();
  const known = ['0000', '0001', 'SUCCESS', '2001', '4000', '4070', '4075', '4101', '4103'];
  return result.status === 0 || result.status === 408 || result.status === 429 || result.status >= 500 ||
    (result.ok && !known.includes(code));
}
function pendingUnknown(reference: string, result: RequestResult): ProviderResult {
  return {
    provider: 'hubtel', ok: false, status: 'processing', providerReference: reference,
    message: 'Hubtel response was inconclusive; reconcile by the same ClientReference before retrying',
    raw: result.json,
  };
}

function failure(providerReference: string, message: string, raw?: unknown): ProviderResult {
  return { provider: 'hubtel', ok: false, status: 'failed', providerReference, message, raw };
}

function transactionId(data: any, fallback: string): string {
  return String(data?.TransactionId ?? data?.transactionId ?? data?.id ?? fallback);
}

function bankCode(bank: BankDisbursementDetails): string | null {
  const supplied = String(bank.bankCode ?? '').trim();
  if (/^300\d{3}$/.test(supplied) && Object.values(HUBTEL_BANK_CODES).includes(supplied)) return supplied;
  const name = bank.bankName.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const exact = HUBTEL_BANK_CODES[name];
  if (exact) return exact;
  const match = Object.entries(HUBTEL_BANK_CODES).find(([label]) => name.includes(label) || label.includes(name));
  return match?.[1] ?? null;
}

export const hubtelAdapter = {
  async chargeMomo(
    req: MomoChargeRequest, creds: HubtelCredentials, callbackUrl: string, clientReference: string,
  ): Promise<ProviderResult> {
    const phone = internationalPhone(req.phone);
    const amount = validAmount(req.amount);
    if (!phone) return failure('', 'A valid Ghana mobile number is required');
    if (amount === null) return failure('', 'Amount must be positive and have at most two decimal places');
    if (!clientReferenceIsValid(clientReference)) return failure('', 'ClientReference must be unique, alphanumeric and at most 36 characters');
    if (!callbackIsHttps(callbackUrl)) return failure('', 'Hubtel callback URL must use HTTPS');
    const path = '/merchantaccount/merchants/' + encodeURIComponent(creds.collectionAccount) + '/receive/mobilemoney';
    const body: Record<string, unknown> = {
      CustomerName: req.customerName,
      CustomerMsisdn: phone,
      Channel: CHANNELS[req.network],
      Amount: amount,
      PrimaryCallbackUrl: callbackUrl,
      Description: req.description.slice(0, 100),
      ClientReference: clientReference,
    };
    if (req.customerEmail) body.CustomerEmail = req.customerEmail;
    const result = await request('rmp', path, creds, { method: 'POST', body });
    const data = result.json?.Data ?? result.json?.data ?? {};
    if (!responseAccepted(result)) {
      if (inconclusive(result)) return pendingUnknown(clientReference, result);
      return failure(transactionId(data, ''), result.json?.Message ?? result.json?.message ?? 'Hubtel rejected the collection (HTTP ' + result.status + ')', result.json);
    }
    const rawStatus = data.Status ?? data.status;
    const mapped = mapStatus(rawStatus, result.json?.ResponseCode ?? result.json?.responseCode);
    const status = mapped === 'success' && !rawStatus ? 'processing' : mapped;
    return {
      provider: 'hubtel', ok: true, status,
      providerReference: transactionId(data, clientReference),
      message: result.json?.Message ?? result.json?.message ?? 'Hubtel accepted the collection request',
      raw: result.json,
    };
  },

  async disburseMomo(
    req: DisbursementRequest, creds: HubtelCredentials, callbackUrl: string, clientReference: string,
  ): Promise<ProviderResult> {
    const phone = internationalPhone(req.phone ?? '');
    const amount = validAmount(req.amount);
    if (!phone || !req.network) return failure('', 'MoMo disbursement requires a valid Ghana phone number and network');
    if (amount === null) return failure('', 'Amount must be positive and have at most two decimal places');
    if (!clientReferenceIsValid(clientReference)) return failure('', 'ClientReference must be unique, alphanumeric and at most 36 characters');
    if (!callbackIsHttps(callbackUrl)) return failure('', 'Hubtel callback URL must use HTTPS');
    const path = '/api/merchants/' + encodeURIComponent(creds.disbursementAccount) + '/send/mobilemoney';
    const body: Record<string, unknown> = {
      RecipientName: req.recipientName,
      RecipientMsisdn: phone,
      Channel: CHANNELS[req.network],
      Amount: amount,
      PrimaryCallbackURL: callbackUrl,
      Description: req.description.slice(0, 100),
      ClientReference: clientReference,
    };
    const result = await request('smp', path, creds, { method: 'POST', body });
    const data = result.json?.Data ?? result.json?.data ?? {};
    if (!responseAccepted(result)) {
      if (inconclusive(result)) return pendingUnknown(clientReference, result);
      return failure(transactionId(data, ''), result.json?.Message ?? result.json?.message ?? 'Hubtel rejected the MoMo payout (HTTP ' + result.status + ')', result.json);
    }
    const rawStatus = data.transactionStatus ?? data.status;
    const mapped = mapStatus(rawStatus, result.json?.ResponseCode ?? result.json?.responseCode);
    return {
      provider: 'hubtel', ok: true,
      status: mapped === 'success' && !rawStatus ? 'processing' : mapped,
      providerReference: transactionId(data, clientReference),
      message: result.json?.Message ?? result.json?.message ?? 'Hubtel accepted the MoMo payout',
      raw: result.json,
    };
  },

  async disburseBank(
    req: DisbursementRequest, bank: BankDisbursementDetails, creds: HubtelCredentials,
    callbackUrl: string, clientReference: string,
  ): Promise<ProviderResult> {
    const amount = validAmount(req.amount);
    const code = bankCode(bank);
    if (!code) return failure('', 'A supported Hubtel GhIPSS bank code is required; verify the bank before payout');
    if (amount === null) return failure('', 'Amount must be positive and have at most two decimal places');
    if (!clientReferenceIsValid(clientReference)) return failure('', 'ClientReference must be unique, alphanumeric and at most 36 characters');
    if (!callbackIsHttps(callbackUrl)) return failure('', 'Hubtel callback URL must use HTTPS');
    const path = '/api/merchants/' + encodeURIComponent(creds.disbursementAccount) + '/send/bank/gh/' + code;
    const body: Record<string, unknown> = {
      Amount: amount,
      BankName: bank.bankName,
      BankAccountNumber: bank.accountNumber,
      BankAccountName: bank.accountName || req.recipientName,
      ClientReference: clientReference,
      PrimaryCallbackUrl: callbackUrl,
      Description: req.description.slice(0, 100),
    };
    const result = await request('smp', path, creds, { method: 'POST', body });
    const data = result.json?.Data ?? result.json?.data ?? {};
    if (!responseAccepted(result)) {
      if (inconclusive(result)) return pendingUnknown(clientReference, result);
      return failure(transactionId(data, ''), result.json?.Message ?? result.json?.message ?? 'Hubtel rejected the bank payout (HTTP ' + result.status + ')', result.json);
    }
    const rawStatus = data.transactionStatus ?? data.status;
    const mapped = mapStatus(rawStatus, result.json?.ResponseCode ?? result.json?.responseCode);
    return {
      provider: 'hubtel', ok: true,
      status: mapped === 'success' && !rawStatus ? 'processing' : mapped,
      providerReference: transactionId(data, clientReference),
      message: result.json?.Message ?? result.json?.message ?? 'Hubtel accepted the bank payout',
      raw: result.json,
    };
  },

  async verify(
    kind: 'collection' | 'disbursement', clientReference: string, creds: HubtelCredentials,
  ): Promise<ProviderResult> {
    if (!clientReferenceIsValid(clientReference)) return failure('', 'A valid client reference is required for Hubtel status verification');
    const service: Service = kind === 'collection' ? 'api-txnstatus' : 'smrsc';
    const path = kind === 'collection'
      ? '/transactions/' + encodeURIComponent(creds.collectionAccount) + '/status'
      : '/api/merchants/' + encodeURIComponent(creds.disbursementAccount) + '/transactions/status';
    const result = await request(service, path, creds, { query: { clientReference } });
    const data = result.json?.Data ?? result.json?.data ?? {};
    if (!responseAccepted(result)) {
      return {
        provider: 'hubtel', ok: false, status: 'processing',
        providerReference: transactionId(data, clientReference),
        message: 'Hubtel status is not yet verifiable; keep the payment pending',
        raw: result.json,
      };
    }
    const rawStatus = kind === 'collection'
      ? (data.status ?? data.Status)
      : (data.transactionStatus ?? data.TransactionStatus ?? data.status);
    return {
      provider: 'hubtel', ok: true,
      status: mapStatus(rawStatus, result.json?.ResponseCode ?? result.json?.responseCode),
      providerReference: transactionId(data, clientReference),
      message: 'Hubtel provider status verified',
      raw: result.json,
    };
  },

  /**
   * Hubtel v1 production callbacks do not define a verifiable signature.
   * This performs syntax/reference validation only. gateway.ts must verify
   * the authenticated provider status before updating an intent. Trusted
   * ingress must also enforce Hubtel's documented source-IP allowlist.
   */
  verifyWebhook(rawBody: string, _headers: Headers, _creds: HubtelCredentials): { valid: boolean; reason?: string } {
    try {
      const body = JSON.parse(rawBody);
      const data = body?.Data ?? body?.data ?? {};
      const reference = data.ClientReference ?? data.clientReference ?? body.ClientReference ?? body.clientReference;
      if (typeof reference !== 'string' || !clientReferenceIsValid(reference)) {
        return { valid: false, reason: 'missing or invalid Hubtel ClientReference' };
      }
      return { valid: true, reason: 'payload parsed; authenticated status re-check required' };
    } catch {
      return { valid: false, reason: 'malformed JSON' };
    }
  },
};
