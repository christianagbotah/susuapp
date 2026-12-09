'use client';

import { useState } from 'react';
import {ManualCorrectionPanel} from '@/components/pages/shared/manual-correction-panel';
import {JournalTrialBalance} from './journal-trial-balance';
import {SourceReconciliation} from './source-reconciliation';
import {WalletLiability} from './wallet-liability';
import { useAccountantStore } from '@/store/staff-stores';
import { formatGHS, formatDate } from '@/lib/formatters';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { motion } from 'framer-motion';
import { BookOpen, Search, Filter, RefreshCw, CloudCheck, CloudOff } from 'lucide-react';
import type { LedgerEntry } from '@/lib/types';

export function AccountantLedger() {
  const { ledger: recentLedger, serverSynced, hydrateFromServer } = useAccountantStore();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | LedgerEntry['status']>('all');
  const [detail, setDetail] = useState<LedgerEntry | null>(null);
  const [syncing, setSyncing] = useState(false);

  const ledger = serverSynced ? recentLedger : [];
  const filtered = ledger.filter(l =>
    (statusFilter === 'all' || l.status === statusFilter) &&
    `${l.reference} ${l.accountName} ${l.accountCode} ${l.narration}`.toLowerCase().includes(query.toLowerCase())
  );

  const totalDebit = ledger.filter(l => l.status !== 'draft').reduce((s, l) => s + l.debit, 0);
  const totalCredit = ledger.filter(l => l.status !== 'draft').reduce((s, l) => s + l.credit, 0);
  const balanced = totalDebit === totalCredit;

  const handleSync = async () => {
    setSyncing(true);
    const ok = await hydrateFromServer();
    setSyncing(false);
    if (ok) toast.success('Ledger synced from the server books (GET /journal).');
    else toast.info('Server journal unavailable — no current report.', { description: 'Sign in via the API and try again.' });
  };

  const statusBadge = (s: LedgerEntry['status']) => ({
    posted: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
    draft: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    reversed: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  }[s]);

  return (
    <div className="space-y-5">
      <JournalTrialBalance />
      <SourceReconciliation />
      <WalletLiability />
      <ManualCorrectionPanel role="accountant"/>
      <p role="note" className="rounded-lg border bg-muted/40 p-3 text-sm">Direct manual posting and reversals are unavailable until independently authorized, source-linked accounting corrections are implemented. Recorded journal history is read-only.</p>
      {/* Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Search entries by reference, account or narration..." value={query} onChange={e => setQuery(e.target.value)} className="pl-9 min-h-[44px]" />
        </div>
        <Select value={statusFilter} onValueChange={v => setStatusFilter(v as 'all' | LedgerEntry['status'])}>
          <SelectTrigger className="w-full min-h-[44px] sm:w-[170px]">
            <Filter className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="posted">Posted</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="reversed">Reversed</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" className="min-h-[44px] touch-manipulation" onClick={handleSync} disabled={syncing}>
          <RefreshCw className={`mr-2 h-4 w-4 ${syncing ? 'animate-spin' : ''}`} /> Sync
        </Button>
      </div>

      {/* Server books status — the ledger reads the API's books of record when synced */}
      <div className="flex items-center gap-2">
        {serverSynced ? (
          <Badge className="gap-1 bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
            <CloudCheck className="h-3 w-3" /> Recent server journal entries
          </Badge>
        ) : (
          <Badge variant="outline" className="gap-1 text-muted-foreground">
            <CloudOff className="h-3 w-3" /> Server journal not loaded — no displayed evidence
          </Badge>
        )}
      </div>

      {/* Trial balance check */}
      <Card className={`border-l-4 ${balanced ? 'border-emerald-500' : 'border-red-500'}`}>
        <CardContent className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <BookOpen className={`h-8 w-8 ${balanced ? 'text-emerald-500' : 'text-red-500'}`} />
            <div>
              <p className="text-sm font-semibold">{ledger.length===0?'No displayed journal evidence':balanced ? 'Displayed entries balance' : 'Displayed entries out of balance'}</p>
              <p className="text-xs text-muted-foreground">Dr {formatGHS(totalDebit)} · Cr {formatGHS(totalCredit)}</p>
            </div>
          </div>
          <Badge className={statusBadge(balanced ? 'posted' : 'draft')}>{ledger.length===0?'No evidence':balanced ? 'Debits = Credits' : 'Investigate difference'}</Badge>
        </CardContent>
      </Card>

      {/* Entries */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">Journal Entries</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {/* Desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-4 py-2.5 font-medium">Ref</th>
                  <th className="px-4 py-2.5 font-medium">Account</th>
                  <th className="px-4 py-2.5 text-right font-medium">Debit</th>
                  <th className="px-4 py-2.5 text-right font-medium">Credit</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>

                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.map(l => (
                  <tr
                    key={l.id}
                    onClick={() => setDetail(l)}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDetail(l); } }}
                    role="button"
                    tabIndex={0}
                    aria-label={`View journal entry ${l.reference}`}
                    className={`cursor-pointer border-b transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset ${l.status === 'reversed' ? 'opacity-50' : ''}`}
                  >
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs text-muted-foreground">{formatDate(l.date)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs">{l.reference}</td>
                    <td className="px-4 py-2.5">
                      <p className="font-medium">{l.accountName}</p>
                      <p className="truncate text-xs text-muted-foreground">{l.narration}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-semibold">{l.debit > 0 ? formatGHS(l.debit) : '—'}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-semibold">{l.credit > 0 ? formatGHS(l.credit) : '—'}</td>
                    <td className="px-4 py-2.5"><Badge className={`text-[10px] capitalize ${statusBadge(l.status)}`}>{l.status}</Badge></td>

                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="space-y-2 p-3 md:hidden">
            {filtered.map(l => (
              <div
                key={l.id}
                onClick={() => setDetail(l)}
                onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDetail(l); } }}
                role="button"
                tabIndex={0}
                aria-label={`View journal entry ${l.reference}`}
                className={`cursor-pointer rounded-lg border p-3 transition-all hover:border-primary/40 hover:bg-muted/30 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${l.status === 'reversed' ? 'opacity-50' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold">{l.accountName}</p>
                  <Badge className={`text-[10px] capitalize ${statusBadge(l.status)}`}>{l.status}</Badge>
                </div>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">{l.reference} · {formatDate(l.date)} · {l.narration}</p>
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-sm font-bold">{l.debit > 0 ? `Dr ${formatGHS(l.debit)}` : `Cr ${formatGHS(l.credit)}`}</span>

                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Entry detail dialog */}
      <Dialog open={!!detail} onOpenChange={() => setDetail(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto overscroll-contain ">
          <DialogHeader>
            <DialogTitle>Journal Entry Detail</DialogTitle>
            <DialogDescription>General ledger posting — {detail?.reference}</DialogDescription>
          </DialogHeader>
          {detail && (
            <div className="space-y-4">
              {/* Identity header */}
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-900/30">
                  <BookOpen className="h-5 w-5 text-emerald-700 dark:text-emerald-300" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-lg font-semibold">{detail.reference}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2">
                    <Badge className={`text-[10px] capitalize ${statusBadge(detail.status)}`}>{detail.status}</Badge>
                    <span className="text-xs text-muted-foreground">{formatDate(detail.date)}</span>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Account</p>
                  <p className="truncate text-sm font-medium">{detail.accountName}</p>
                  <p className="font-mono text-xs text-muted-foreground">{detail.accountCode}</p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Posted by</p>
                  <p className="truncate text-sm font-medium">{detail.postedBy}</p>
                  <p className="text-xs text-muted-foreground">{formatDate(detail.date)}</p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Debit (₵)</p>
                  <p className="text-sm font-bold">{detail.debit > 0 ? formatGHS(detail.debit) : '—'}</p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Credit (₵)</p>
                  <p className="text-sm font-bold">{detail.credit > 0 ? formatGHS(detail.credit) : '—'}</p>
                </div>
              </div>
              <div className="space-y-1.5 rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Narration</p>
                <p className="text-sm">{detail.narration}</p>
              </div>

            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
