'use client';

import { useState } from 'react';
import { useComplianceStore } from '@/store/staff-stores';
import { formatGHS, formatDate } from '@/lib/formatters';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { motion } from 'framer-motion';
import { EmptyState } from '@/components/shared/mobile-components';
import { ShieldAlert, Search, FileWarning, Send, CheckCircle2, Eye, XCircle } from 'lucide-react';
import type { AMLAlert } from '@/lib/types';

const severityBadge: Record<AMLAlert['severity'], string> = {
  critical: 'bg-red-600 text-white',
  high: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  medium: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  low: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const statusMeta: Record<AMLAlert['status'], string> = {
  open: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  investigating: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  escalated: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  closed_false_positive: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
  closed_str_filed: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
};

export function ComplianceAmlAlerts() {
  const { alerts } = useComplianceStore();
  const [filter, setFilter] = useState('active');
  const [detail, setDetail] = useState<AMLAlert | null>(null);
  const filtered = alerts.filter(a => filter === 'all' ? true : filter === 'active' ? ['open', 'investigating', 'escalated'].includes(a.status) : a.status === filter);

  return (
    <div className="space-y-5">
      <p className="rounded-lg border border-amber-300 p-3 text-sm">Sample AML alerts only. Investigation, escalation and STR submission require a verified case-management service. No real customer information should be entered.</p>
      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        {([
          ['active', 'Active'],
          ['open', 'Open'],
          ['investigating', 'Investigating'],
          ['closed_str_filed', 'STR Filed'],
          ['closed_false_positive', 'False Positive'],
          ['all', 'All'],
        ] as const).map(([key, label]) => (
          <Button key={key} size="sm" variant={filter === key ? 'default' : 'outline'} className="min-h-[40px] touch-manipulation" onClick={() => setFilter(key)}>
            {label}
          </Button>
        ))}
      </div>

      {/* Alerts */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <EmptyState
            icon={ShieldAlert}
            title="No alerts found"
            description="Try adjusting the status filter."
          />
        ) : filtered.map((a, i) => (
          <motion.div key={a.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: i * 0.05 }}>
            <Card className={`mobile-card ${a.severity === 'critical' && !a.status.startsWith('closed') ? 'border-l-4 border-red-500' : ''}`}>
              <CardContent className="p-4">
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className={`text-[10px] ${severityBadge[a.severity]}`}>{a.severity}</Badge>
                      <p className="font-semibold">{a.customerName}</p>
                      <Badge variant="outline" className={`text-[10px] ${statusMeta[a.status]}`}>{a.status.replace(/_/g, ' ')}</Badge>
                    </div>
                    <p className="mt-1 text-xs font-medium text-foreground/80">{a.rule}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{a.description}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">Triggered {formatDate(a.triggeredDate)}{a.assignedTo ? ` · assigned to ${a.assignedTo}` : ''}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-end">
                    {a.amount > 0 && <p className="text-sm font-bold">{formatGHS(a.amount)}</p>}
                    <Button size="sm" variant="outline" className="min-h-[38px] touch-manipulation" onClick={() => setDetail(a)}>
                      <Eye className="mr-1 h-3.5 w-3.5" /> Review
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>

      {/* Detail dialog */}
      <Dialog open={!!detail} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent className="max-w-lg">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <ShieldAlert className={`h-5 w-5 ${detail.severity === 'critical' ? 'text-red-500' : 'text-amber-500'}`} />
                  AML Case — {detail.customerName}
                </DialogTitle>
                <DialogDescription>{detail.rule} · Case opened {formatDate(detail.triggeredDate)}</DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="rounded-lg bg-muted/50 p-3">
                  <p className="text-xs text-muted-foreground">Suspicious pattern</p>
                  <p className="text-sm">{detail.description}</p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border p-3">
                    <p className="text-xs text-muted-foreground">Amount involved</p>
                    <p className="text-sm font-bold">{detail.amount > 0 ? formatGHS(detail.amount) : 'N/A'}</p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="text-xs text-muted-foreground">Customer ID</p>
                    <p className="font-mono text-sm">{detail.customerId}</p>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">Illustrative case only. No investigation outcome, external escalation or regulatory filing is verified.</p>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

    </div>
  );
}
