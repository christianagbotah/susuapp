'use client';
import {CashIntake} from '@/components/pages/shared/cash-intake';
import {useAgentStore} from '@/store/app-store';
export function AgentCollections(){const owner=useAgentStore(s=>s.user.id);return <CashIntake role="agent" owner={owner}/>;}
