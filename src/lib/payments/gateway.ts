/**
 * iSusuPro — Payment Gateway Facade
 * -----------------------------------
 * The single entry point used by the API routes:
 *
 *   chargeMomo()    — customer pays INTO the platform via MoMo
 *   disburse()      — platform pays OUT via MoMo or bank
 *   verifyIntent()  — poll the provider (or simulator) for status
 *   handleWebhook() — process provider callbacks
 *
 * For every request the facade:
 *   1. Resolves the provider (explicit > active setting > first
 *      configured), and its mode (live vs simulation).
 *   2. Creates a PaymentIntent in the ledger with an ISU- reference.
 *   3. Calls the real provider adapter, or the simulator when no
 *      credentials are configured.
 *   4. Returns the intent immediately — terminal states arrive via
 *      polling (verify) or webhooks, exactly like real rails.
 */

import { randomUUID } from 'crypto';
import type {
  DisbursementRequest,
  MomoChargeRequest,
  PaymentIntent,
  PaymentMode,
  PaymentProvider,
  ProviderResult,
} from './types';
import { computeFee } from './types';
import { createIntent, findByAnyReference, recordWebhookEvent, updateIntent } from './ledger';
import { resolveProvider, getActiveProvider } from './server-config';
import { scheduleSimulatedResolution, simulatedCharge, simulatedDisbursement } from './simulator';
import { hubtelAdapter, type HubtelCredentials } from './providers/hubtel';
import { paystackAdapter, type PaystackCredentials } from './providers/paystack';

export function generateReference(): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const noise = Math.floor(Math.random() * 9000 + 1000);
  return `ISU${stamp}${noise}`;
}

async function pickProvider(explicit?: PaymentProvider | null): Promise<{
  provider: PaymentProvider;
  mode: PaymentMode;
  fees: { percent: number; flat: number };
}> {
  if (explicit === 'hubtel' || explicit === 'paystack') {
    const resolved = await resolveProvider(explicit);
    return { provider: resolved.provider, mode: resolved.mode, fees: resolved.fees };
  }
  const active = await getActiveProvider();
  if (active) {
    const resolved = await resolveProvider(active);
    return { provider: resolved.provider, mode: resolved.mode, fees: resolved.fees };
  }
  // No active preference — prefer the first provider that is fully configured
  for (const candidate of ['hubtel', 'paystack'] as const) {
    const resolved = await resolveProvider(candidate);
    if (resolved.mode !== 'simulation') return { provider: resolved.provider, mode: resolved.mode, fees: resolved.fees };
  }
  const fallback = await resolveProvider('hubtel'); // default aggregator for Ghana
  return { provider: fallback.provider, mode: fallback.mode, fees: fallback.fees };
}

function callbackUrl(origin: string, provider: PaymentProvider): string {
  return `${origin.replace(/\/$/, '')}/api/payments/webhook/${provider}`;
}

/* ------------------------------------------------------------------ */
/* COLLECTIONS                                                         */
/* ------------------------------------------------------------------ */

export async function chargeMomo(
  req: MomoChargeRequest,
  options: { provider?: PaymentProvider | null; origin: string },
): Promise<PaymentIntent> {
  const picked = await pickProvider(options.provider);
  const fee = computeFee(req.amount, picked.fees);
  const now = new Date().toISOString();
  const reference = generateReference();

  const intent: PaymentIntent = {
    id: randomUUID(),
    reference,
    provider: picked.provider,
    providerReference: null,
    mode: picked.mode,
    direction: 'collection',
    purpose: req.purpose,
    channel: 'momo',
    amount: req.amount,
    fee,
    total: Math.round((req.amount + fee) * 100) / 100,
    network: req.network,
    phone: req.phone,
    recipientName: 'iSusuPro Ghana',
    description: req.description,
    status: 'pending',
    message: 'Request created',
    metadata: req.metadata,
    createdAt: now,
    updatedAt: now,
  };
  createIntent(intent);

  let result: ProviderResult;
  if (picked.mode !== 'simulation') {
    const cb = callbackUrl(options.origin, picked.provider);
    const resolved = await resolveProvider(picked.provider);
    result = picked.provider === 'hubtel'
      ? await hubtelAdapter.chargeMomo(req, resolved.credentials as unknown as HubtelCredentials, cb, reference)
      : await paystackAdapter.chargeMomo(req, resolved.credentials as unknown as PaystackCredentials, cb);
  } else {
    result = simulatedCharge(picked.provider, reference);
    scheduleSimulatedResolution(intent);
  }

  return updateIntent(reference, {
    providerReference: result.providerReference || null,
    status: result.status,
    message: result.message,
  }) ?? intent;
}

/* ------------------------------------------------------------------ */
/* DISBURSEMENTS                                                       */
/* ------------------------------------------------------------------ */

export async function disburse(
  req: DisbursementRequest,
  options: { provider?: PaymentProvider | null; origin: string },
): Promise<PaymentIntent> {
  const picked = await pickProvider(options.provider);
  const fee = computeFee(req.amount, picked.fees);
  const now = new Date().toISOString();
  const reference = generateReference();

  const intent: PaymentIntent = {
    id: randomUUID(),
    reference,
    provider: picked.provider,
    providerReference: null,
    mode: picked.mode,
    direction: 'disbursement',
    purpose: req.purpose,
    channel: req.channel,
    amount: req.amount,
    fee,
    total: req.amount, // recipient gets the full amount; platform absorbs the fee
    network: req.network,
    phone: req.phone,
    bank: req.bank,
    recipientName: req.recipientName,
    description: req.description,
    status: 'pending',
    message: 'Request created',
    metadata: req.metadata,
    createdAt: now,
    updatedAt: now,
  };
  createIntent(intent);

  let result: ProviderResult;
  if (picked.mode !== 'simulation') {
    const cb = callbackUrl(options.origin, picked.provider);
    const resolved = await resolveProvider(picked.provider);
    if (picked.provider === 'hubtel') {
      const creds = resolved.credentials as unknown as HubtelCredentials;
      result = req.channel === 'momo'
        ? await hubtelAdapter.disburseMomo(req, creds, cb, reference)
        : await hubtelAdapter.disburseBank(req, req.bank!, creds, cb, reference);
    } else {
      const creds = resolved.credentials as unknown as PaystackCredentials;
      result = req.channel === 'momo'
        ? await paystackAdapter.disburseMomo(req, creds, cb)
        : await paystackAdapter.disburseBank(req, req.bank!, creds, cb);
    }
  } else {
    result = simulatedDisbursement(picked.provider, reference);
    scheduleSimulatedResolution(intent);
  }

  return updateIntent(reference, {
    providerReference: result.providerReference || null,
    status: result.status,
    message: result.message,
  }) ?? intent;
}

/* ------------------------------------------------------------------ */
/* VERIFICATION (polling)                                              */
/* ------------------------------------------------------------------ */

export async function verifyIntent(reference: string): Promise<PaymentIntent | null> {
  const intent = getByReferenceSafe(reference);
  if (!intent) return null;

  // Terminal states never change; pending/processing in live mode → ask the provider
  if (intent.mode !== 'simulation' && (intent.status === 'pending' || intent.status === 'processing')) {
    const resolved = await resolveProvider(intent.provider);
    let result: ProviderResult | null = null;
    if (intent.provider === 'hubtel') {
      result = await hubtelAdapter.verify(intent.direction, intent.reference, resolved.credentials as unknown as HubtelCredentials);
    } else {
      if (!intent.providerReference) return intent;
      result = await paystackAdapter.verify(intent.direction, intent.providerReference, resolved.credentials as unknown as PaystackCredentials);
    }
    if (result.status !== intent.status) {
      return updateIntent(reference, { status: result.status, message: result.message });
    }
  }
  return intent;
}

function getByReferenceSafe(reference: string): PaymentIntent | null {
  return findByAnyReference(reference);
}

/* ------------------------------------------------------------------ */
/* WEBHOOKS                                                            */
/* ------------------------------------------------------------------ */

export async function handleWebhook(
  provider: PaymentProvider,
  rawBody: string,
  headers: Headers,
): Promise<{ received: boolean; matched: boolean; reason?: string }> {
  const resolved = await resolveProvider(provider);
  if (resolved.mode === 'simulation') return { received: false, matched: false, reason: 'provider is not configured' };

  let parsed: any;
  try { parsed = JSON.parse(rawBody); } catch { return { received: false, matched: false, reason: 'malformed JSON' }; }
  const check = provider === 'paystack'
    ? paystackAdapter.verifyWebhook(rawBody, headers, resolved.credentials as unknown as PaystackCredentials)
    : hubtelAdapter.verifyWebhook(rawBody, headers, resolved.credentials as unknown as HubtelCredentials);
  if (!check.valid) return { received: false, matched: false, reason: check.reason };

  const data = parsed?.Data ?? parsed?.data ?? {};
  const event = String(parsed?.event ?? parsed?.Event ?? (provider === 'hubtel' ? 'transaction.status' : 'unknown'));
  const ref = data.ClientReference ?? data.clientReference ?? data.reference ?? data.transfer_code ??
    parsed?.ClientReference ?? parsed?.clientReference;
  const intent = typeof ref === 'string' ? findByAnyReference(ref) : null;

  recordWebhookEvent({
    id: 'wh-' + Date.now() + '-' + Math.floor(Math.random() * 9999),
    provider,
    event,
    reference: intent?.reference ?? (typeof ref === 'string' ? ref : undefined),
    simulated: false,
    payloadPreview: JSON.stringify({ event, reference: typeof ref === 'string' ? ref : null }).slice(0, 500),
    receivedAt: new Date().toISOString(),
  });
  if (!intent) return { received: true, matched: false, reason: 'no matching intent' };
  if (['success', 'failed', 'cancelled', 'refunded'].includes(intent.status)) {
    return { received: true, matched: true, reason: 'intent already terminal' };
  }

  let verification: ProviderResult;
  if (provider === 'hubtel') {
    // Hubtel v1 callbacks have no production signature contract. Never trust
    // callback status; verify the ClientReference against authenticated status API.
    verification = await hubtelAdapter.verify(intent.direction, intent.reference, resolved.credentials as unknown as HubtelCredentials);
  } else {
    const providerReference = String(data.reference ?? data.transfer_code ?? intent.providerReference ?? '');
    if (!providerReference) return { received: true, matched: true, reason: 'provider reference missing' };
    verification = await paystackAdapter.verify(intent.direction, providerReference, resolved.credentials as unknown as PaystackCredentials);
  }

  if (!verification.ok || verification.status === 'processing' || verification.status === 'pending') {
    return { received: true, matched: true, reason: 'authenticated provider status is not final' };
  }
  const verifiedData = (verification.raw as any)?.Data ?? (verification.raw as any)?.data ?? {};
  const rawAmount = provider === 'hubtel'
    ? (verifiedData.Amount ?? verifiedData.amount)
    : verifiedData.amount;
  if (typeof rawAmount !== 'number' || !Number.isFinite(rawAmount)) {
    return { received: true, matched: true, reason: 'provider status did not include a verifiable amount' };
  }
  const verifiedPesewas = provider === 'hubtel' ? Math.round(rawAmount * 100) : Math.round(rawAmount);
  if (verifiedPesewas !== Math.round(intent.amount * 100)) {
    return { received: true, matched: true, reason: 'provider amount does not match the payment intent' };
  }

  updateIntent(intent.reference, {
    providerReference: verification.providerReference || intent.providerReference,
    status: verification.status,
    message: 'Provider status verified: ' + verification.status,
  });
  return { received: true, matched: true };
}
