'use client';

import React, { useCallback, useState, useSyncExternalStore } from 'react';
import { ArrowUpRight, LifeBuoy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { UserManual } from '@/components/pages/shared/user-manual';

/**
 * Standalone User Manual shell — served at /manual so the manual opens in
 * its own tab with none of the main app's navigation. It re-derives the
 * reader's portal from the login session so "My role" still lands on their
 * own chapter, and lets signed-out readers pick any role from the header.
 */

const PORTALS: { id: string; label: string }[] = [
  { id: 'customer', label: 'Customer' },
  { id: 'treasurer', label: 'Group Treasurer' },
  { id: 'agent', label: 'Susu Agent' },
  { id: 'branch-manager', label: 'Branch Manager' },
  { id: 'loan-officer', label: 'Loan Officer' },
  { id: 'teller', label: 'Teller / Cashier' },
  { id: 'field-supervisor', label: 'Field Supervisor' },
  { id: 'accountant', label: 'Accountant' },
  { id: 'compliance-officer', label: 'Compliance Officer' },
  { id: 'admin', label: 'System Admin' },
];

/** localStorage key the app writes on login (see setPortal in app-store). */
const PORTAL_KEY = 'isusupro-portal';

/** Cross-tab: another manual tab (or a fresh login) changes the role. */
function subscribeToStorage(callback: () => void) {
  window.addEventListener('storage', callback);
  return () => window.removeEventListener('storage', callback);
}

function readSavedPortal(): string {
  try {
    const saved = window.localStorage.getItem(PORTAL_KEY);
    return saved && PORTALS.some((p) => p.id === saved) ? saved : 'customer';
  } catch {
    return 'customer';
  }
}

export function ManualStandalone() {
  // Saved portal via external store (SSR-safe, no hydration mismatch);
  // in-tab switches via the local override.
  const savedPortal = useSyncExternalStore(
    subscribeToStorage,
    readSavedPortal,
    () => 'customer',
  );
  const [override, setOverride] = useState<string | null>(null);
  const portal = override ?? savedPortal;

  const focusRole = useCallback((next: string) => {
    setOverride(next);
    // The documentation filter must never modify the app session role.
  }, []);

  const label = PORTALS.find((p) => p.id === portal)?.label ?? 'Customer';

  return (
    <div className="min-h-dvh w-full min-w-0 bg-background">
      {/* Minimal chrome — deliberately no app sidebar/drawer/bottom nav */}
      <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/75">
        <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 py-2 grid grid-cols-1 gap-2 sm:flex sm:items-center sm:justify-between sm:gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <LifeBuoy className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <p className="font-bold text-sm sm:text-base leading-tight tracking-tight">
                iSusuPro <span className="text-muted-foreground font-medium">· User Manual</span>
              </p>
              <p className="text-[11px] text-muted-foreground leading-none mt-1 hidden sm:block">
                Every page and button of all ten portals
              </p>
            </div>
          </div>

          <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-2 min-w-0 sm:flex sm:items-center sm:shrink-0">
            <Select value={portal} onValueChange={focusRole}>
              <SelectTrigger
                aria-label="Focus a role"
                className="h-auto min-h-10 w-full min-w-0 whitespace-normal sm:w-[190px] text-xs [&_[data-slot=select-value]]:min-w-0 [&_[data-slot=select-value]]:line-clamp-none [&_[data-slot=select-value]]:whitespace-normal"
              >
                <SelectValue placeholder="Focus a role" />
              </SelectTrigger>
              <SelectContent>
                {PORTALS.map((p) => (
                  <SelectItem key={p.id} value={p.id} className="text-xs">
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              asChild
              size="sm"
              variant="outline"
              className="h-auto min-h-10 w-full min-w-0 whitespace-normal text-xs sm:w-auto"
            >
              <a href="/" rel="noreferrer">
                Open app
                <ArrowUpRight className="ml-1 h-4 w-4" />
              </a>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full min-w-0 max-w-7xl px-3 sm:px-6 py-4 sm:py-6">
        <UserManual
          portal={portal}
          onNavigate={(page) => window.location.assign(`/?page=${encodeURIComponent(page)}`)}
        />
        <p className="sr-only" aria-live="polite">
          Manual focused on the {label} role
        </p>
      </main>
    </div>
  );
}
