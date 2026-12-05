'use client';
import {useTreasurerStore} from '@/store/app-store';
import {StaffSettings} from '@/components/shared/staff-settings';
export function TreasurerSettings(){const userId=useTreasurerStore(s=>s.user.id);return <StaffSettings portal="treasurer" userId={userId}/>;}
