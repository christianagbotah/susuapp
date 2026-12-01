'use client';
import {PortfolioControl} from './portfolio-control';
import {StatementEvidence} from './statement-evidence';
import {CashFlowEvidence} from './cash-flow-evidence';
import {YearEndEvidence} from './year-end-evidence';
export function AccountantStatements(){return <div className="space-y-5"><div role="note" className="rounded-lg border bg-muted/40 p-3 text-sm">Official statements require verified opening balances, reconciled subledgers, approved accounting policies and independent sign-off. No sample statement figures or regulatory submission are available.</div><StatementEvidence/><CashFlowEvidence/><YearEndEvidence/><PortfolioControl/></div>;}
