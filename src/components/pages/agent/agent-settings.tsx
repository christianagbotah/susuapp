'use client';
import {useAgentStore} from '@/store/app-store';
import {StaffSettings} from '@/components/shared/staff-settings';
export function AgentSettings(){const userId=useAgentStore(s=>s.user.id);return <StaffSettings portal="agent" userId={userId}/>;}
