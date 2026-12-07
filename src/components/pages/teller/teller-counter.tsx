'use client';
import {CashIntake} from '@/components/pages/shared/cash-intake';
import {useTellerStore} from '@/store/staff-stores';
export function TellerCounter(){const owner=useTellerStore(s=>s.user.id);return <CashIntake role="teller" owner={owner}/>;}
