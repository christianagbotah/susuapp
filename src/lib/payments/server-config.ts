/**
 * iSusuPro server-side provider readiness.
 * Payment secrets are resolved from server environment only; local JSON
 * settings are not an accepted production secret store.
 */
import { promises as fs } from 'fs';
import path from 'path';
import type {
  GatewayStatusResponse, PaymentMode, PaymentProvider, ProviderFees, StoredGatewayCredentials,
} from './types';

const DATA_DIR = path.join(process.cwd(), '.data');
const CONFIG_FILE = path.join(DATA_DIR, 'payment-gateways.json');
const DEFAULT_FEES: ProviderFees = {
  hubtel: { percent: 1.0, flat: 0.5 },
  paystack: { percent: 1.5, flat: 0 },
};
interface StoredConfig {
  credentials: StoredGatewayCredentials;
  fees: ProviderFees;
  activeProvider: PaymentProvider | null;
  updatedAt?: string;
}
let cache: { at: number; config: StoredConfig } | null = null;
const CACHE_TTL_MS = 3000;

async function readStored(): Promise<StoredConfig> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.config;
  const fallback: StoredConfig = { credentials: {}, fees: DEFAULT_FEES, activeProvider: null };
  try {
    const parsed = JSON.parse(await fs.readFile(CONFIG_FILE, 'utf-8')) as Partial<StoredConfig>;
    const config: StoredConfig = {
      credentials: {},
      fees: {
        hubtel: { ...DEFAULT_FEES.hubtel, ...parsed.fees?.hubtel },
        paystack: { ...DEFAULT_FEES.paystack, ...parsed.fees?.paystack },
      },
      activeProvider: parsed.activeProvider ?? null,
      updatedAt: parsed.updatedAt,
    };
    cache = { at: Date.now(), config };
    return config;
  } catch {
    cache = { at: Date.now(), config: fallback };
    return fallback;
  }
}

export async function saveStoredConfig(update: {
  credentials?: StoredGatewayCredentials;
  fees?: Partial<ProviderFees>;
  activeProvider?: PaymentProvider | null;
}): Promise<StoredConfig> {
  if (update.credentials && Object.values(update.credentials).some(value => value && Object.values(value).some(Boolean))) {
    throw new Error('Payment credentials must be supplied through protected server environment secrets, not local JSON settings.');
  }
  const current = await readStored();
  const next: StoredConfig = {
    credentials: {},
    fees: {
      hubtel: { ...current.fees.hubtel, ...(update.fees?.hubtel ?? {}) },
      paystack: { ...current.fees.paystack, ...(update.fees?.paystack ?? {}) },
    },
    activeProvider: update.activeProvider !== undefined ? update.activeProvider : current.activeProvider,
    updatedAt: new Date().toISOString(),
  };
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(CONFIG_FILE, JSON.stringify(next, null, 2), { encoding: 'utf-8', mode: 0o600 });
  cache = { at: Date.now(), config: next };
  return next;
}

export interface ResolvedProvider {
  provider: PaymentProvider;
  mode: PaymentMode;
  credentials: {
    apiId?: string;
    apiKey?: string;
    collectionAccount?: string;
    disbursementAccount?: string;
    mode?: PaymentMode;
    secretKey?: string;
    publicKey?: string;
  };
  fees: ProviderFees[PaymentProvider];
}

function legacyLiveModeAllowed(): boolean {
  return process.env.NODE_ENV === 'production' && process.env.ISUSU_ENABLE_LEGACY_LIVE_PAYMENTS === '1';
}
function hubtelMode(value: string | undefined): PaymentMode {
  if (value === 'sandbox') return 'sandbox';
  if (value === 'live' && legacyLiveModeAllowed()) return 'live';
  return 'simulation';
}
function paystackMode(value: string | undefined, secretKey: string): PaymentMode {
  if (value === 'sandbox' && secretKey.startsWith('sk_test_')) return 'sandbox';
  if (value === 'live' && secretKey.startsWith('sk_live_') && legacyLiveModeAllowed()) return 'live';
  return 'simulation';
}

export async function resolveProvider(provider: PaymentProvider): Promise<ResolvedProvider> {
  const stored = await readStored();
  const envHubtel = {
    apiId: process.env.HUBTEL_API_ID || '',
    apiKey: process.env.HUBTEL_API_KEY || '',
    collectionAccount: process.env.HUBTEL_COLLECTION_ACCOUNT || '',
    disbursementAccount: process.env.HUBTEL_DISBURSEMENT_ACCOUNT || '',
    mode: hubtelMode(process.env.HUBTEL_MODE),
  };
  const envPaystack = {
    secretKey: process.env.PAYSTACK_SECRET_KEY || '',
    publicKey: process.env.PAYSTACK_PUBLIC_KEY || '',
  };

  if (provider === 'hubtel') {
    const configured = Boolean(
      envHubtel.apiId && envHubtel.apiKey && envHubtel.collectionAccount &&
      envHubtel.disbursementAccount && envHubtel.mode !== 'simulation'
    );
    return {
      provider,
      mode: configured ? envHubtel.mode : 'simulation',
      credentials: envHubtel,
      fees: stored.fees.hubtel,
    };
  }

  const requestedMode = paystackMode(process.env.PAYSTACK_MODE, envPaystack.secretKey);
  const configured = Boolean(envPaystack.secretKey && requestedMode !== 'simulation');
  return {
    provider: 'paystack',
    mode: configured ? requestedMode : 'simulation',
    credentials: envPaystack,
    fees: stored.fees.paystack,
  };
}

export async function getActiveProvider(): Promise<PaymentProvider | null> {
  const stored = await readStored();
  const fromEnv = process.env.ACTIVE_PAYMENT_PROVIDER as PaymentProvider | undefined;
  if (fromEnv === 'hubtel' || fromEnv === 'paystack') return fromEnv;
  return stored.activeProvider;
}
export async function setActiveProvider(provider: PaymentProvider | null): Promise<void> {
  await saveStoredConfig({ activeProvider: provider });
}
function mask(secret?: string): string | null {
  if (!secret) return null;
  if (secret.length <= 8) return '••••';
  return secret.slice(0, 4) + '••••' + secret.slice(-4);
}
export async function getGatewayStatus(): Promise<GatewayStatusResponse> {
  const [hubtel, paystack] = await Promise.all([resolveProvider('hubtel'), resolveProvider('paystack')]);
  const active = await getActiveProvider();
  const effectiveProvider: PaymentProvider = active ??
    (hubtel.mode !== 'simulation' ? 'hubtel' : paystack.mode !== 'simulation' ? 'paystack' : 'hubtel');
  const effectiveMode = effectiveProvider === 'hubtel' ? hubtel.mode : paystack.mode;
  return {
    hubtel: {
      mode: hubtel.mode,
      configured: hubtel.mode !== 'simulation',
      masked: mask(hubtel.credentials.apiId),
      fees: hubtel.fees,
    },
    paystack: {
      mode: paystack.mode,
      configured: paystack.mode !== 'simulation',
      masked: mask(paystack.credentials.secretKey),
      fees: paystack.fees,
    },
    activeProvider: effectiveProvider,
    activeMode: effectiveMode,
    updatedAt: new Date().toISOString(),
  };
}
export { DEFAULT_FEES };
