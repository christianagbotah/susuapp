'use client';
import {IntakeReconciliation} from '@/components/pages/shared/intake-reconciliation';
import {useTellerStore} from '@/store/staff-stores';
export function TellerReconciliation(){const owner=useTellerStore(s=>s.user.id);return <IntakeReconciliation role="teller" owner={owner}/>;}
