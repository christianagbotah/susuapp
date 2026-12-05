'use client';
import {CashCustodyEvidence} from '@/components/pages/shared/cash-custody-evidence';
export function TellerVault(){return <div className="space-y-4"><div><h2 className="text-lg font-semibold">Vault and drawer custody</h2><p className="text-sm text-muted-foreground">Document physical observations. Transfer initiation, delivery and bank settlement are unavailable until an authorized custody ledger is established.</p></div><CashCustodyEvidence role="teller"/></div>;}
