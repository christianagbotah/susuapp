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
    status: picked.mode!=='simulation'&&result.status==='success'?'processing':result.status,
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

function providerAmountMatches(intent: PaymentIntent, provider: PaymentProvider, raw: unknown): boolean {
  const data = (raw as any)?.Data ?? (raw as any)?.data ?? {};
  const amount = provider === 'hubtel' ? (data.Amount ?? data.amount) : data.amount;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return false;
  const scaled = provider === 'hubtel' ? amount * 100 : amount;
  const pesewas = Math.round(scaled);
  const tolerance = provider === 'hubtel' ? Math.min(0.000001, Math.max(1,Math.abs(scaled))*Number.EPSILON*2) : 0;
  const currency = data.Currency ?? data.currency;
  if (currency !== undefined && currency !== 'GHS' || provider === 'paystack' && currency !== 'GHS') return false;
  // The legacy adapter submits principal only. Fee-bearing collections cannot be certified.
  return Number.isSafeInteger(pesewas) && pesewas<=2147483647 && Math.abs(scaled-pesewas)<=tolerance && intent.fee===0 && pesewas===Math.round(intent.amount*100);
}
function providerIdentityMatches(intent: PaymentIntent, result: ProviderResult): boolean {
  if(result.provider!==intent.provider || !result.providerReference || result.providerReference===intent.reference) return false;
  const data=(result.raw as any)?.Data ?? (result.raw as any)?.data ?? {};
  if(intent.provider==='hubtel'){
    const client=data.ClientReference??data.clientReference;
    if(client!==undefined && client!==intent.reference)return false;
    if(intent.providerReference && intent.providerReference!==intent.reference && result.providerReference!==intent.providerReference)return false;
    // An unbound transaction requires an explicit matching client reference.
    return Boolean(intent.providerReference && intent.providerReference!==intent.reference) || client===intent.reference;
  }
  return typeof data.reference==='string' && data.reference===intent.providerReference && result.providerReference===intent.providerReference;
}

export async function verifyIntent(reference: string): Promise<PaymentIntent | null> {
  const intent = getByReferenceSafe(reference);
  if (!intent) return null;
  if (intent.mode === 'simulation' || !['pending', 'processing'].includes(intent.status)) return intent;

  const now = Date.now();
  const createdAt = Date.parse(intent.createdAt);
  const minAgeMs = intent.provider === 'hubtel' ? 5 * 60_000 : 30_000;
  const minIntervalMs = 30_000;
  const lastCheck = intent.lastProviderCheckAt ? Date.parse(intent.lastProviderCheckAt) : NaN;
  if (Number.isFinite(createdAt) && now - createdAt < minAgeMs) return intent;
  if (Number.isFinite(lastCheck) && now - lastCheck < minIntervalMs) return intent;

  const resolved = await resolveProvider(intent.provider);
  if(resolved.mode!==intent.mode)return intent;
  let result: ProviderResult;
  if (intent.provider === 'hubtel') {
    result = await hubtelAdapter.verify(intent.direction, intent.reference, resolved.credentials as unknown as HubtelCredentials);
  } else {
    if (!intent.providerReference) return updateIntent(reference, { lastProviderCheckAt: new Date(now).toISOString() }) ?? intent;
    result = await paystackAdapter.verify(intent.direction, intent.providerReference, resolved.credentials as unknown as PaystackCredentials);
  }

  if(!result.ok || !providerIdentityMatches(intent,result))return updateIntent(intent.reference,{lastProviderCheckAt:new Date(now).toISOString(),message:'Provider identity or status unconfirmed; settlement withheld'}) ?? intent;
  let status = result.status;
  let message = result.message;
  if (result.ok && (status === 'success' || status === 'refunded') && !providerAmountMatches(intent, intent.provider, result.raw)) {
    status = 'processing';
    message = 'Provider status amount did not match the intent; settlement withheld';
  }
  return updateIntent(reference, {
    providerReference: result.providerReference || intent.providerReference,
    status,
    message,
    lastProviderCheckAt: new Date(now).toISOString(),
  }) ?? intent;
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
  if (!intent || intent.provider!==provider || intent.mode!==resolved.mode) return { received: true, matched: false, reason: 'no matching provider intent' };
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
  if(!providerIdentityMatches(intent,verification))return {received:true,matched:true,reason:'provider transaction identity did not match the payment intent'};
  if ((verification.status === 'success' || verification.status === 'refunded') &&
      !providerAmountMatches(intent, provider, verification.raw)) {
    return { received: true, matched: true, reason: 'provider amount did not match the payment intent' };
  }

  updateIntent(intent.reference, {
    providerReference: verification.providerReference || intent.providerReference,
    status: verification.status,
    message: 'Provider status verified: ' + verification.status,
  });
  return { received: true, matched: true };
}
