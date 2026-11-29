'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { useTheme } from 'next-themes';
import { motion, AnimatePresence } from 'framer-motion';
import { useCustomerStore, useAgentStore, useAdminStore, useTreasurerStore, useNavigationStore } from '@/store/app-store';
import {
  useBranchManagerStore, useLoanOfficerStore, useTellerStore,
  useFieldSupervisorStore, useAccountantStore, useComplianceStore,
} from '@/store/staff-stores';
import { getInitials } from '@/lib/formatters';

// Login page loaded with SSR disabled to prevent hydration mismatch from browser extensions
const LoginPage = dynamic(
  () => import('@/components/pages/auth/login-page').then(m => ({ default: m.LoginPage })),
  { ssr: false }
);

import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  BottomTabBar, MobileDrawer, MobilePageHeader, ActionSheet,
  type BottomTabItem,
} from '@/components/shared/mobile-components';

import {
  Landmark,
  LayoutDashboard,
  PiggyBank,
  Wallet,
  ArrowLeftRight,
  Settings,
  Menu,
  LogOut,
  Bell,
  Moon,
  Sun,
  Route,
  Users,
  BadgeDollarSign,
  Building2,
  UsersRound,
  BarChart3,
  ShieldAlert,
  ShieldCheck,
  Gift,
  FileText,
  ChevronDown,
  X,
  Home,
  MoreHorizontal,
  SendHorizontal,
  UserPlus,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  // New module icons
  Banknote,
  Receipt,
  Calculator,
  Smartphone,
  Zap,
  PieChart,
  // Staff portal icons
  ClipboardCheck,
  ClipboardList,
  UserSearch,
  Briefcase,
  Target,
  UserCog,
  Scale,
  BookOpen,
  FileSpreadsheet,
  Vault,
  FileWarning,
  Landmark as LandmarkIcon,
  Radio,
  Route as RouteIcon,
  LifeBuoy,
  Sparkles,
} from 'lucide-react';

// Page component imports
import { CustomerDashboard } from '@/components/pages/customer/customer-dashboard';
import { CustomerSusu } from '@/components/pages/customer/customer-susu';
import { CustomerLoans } from '@/components/pages/customer/customer-loans';
import { CustomerWallet } from '@/components/pages/customer/customer-wallet';
import { CustomerTransactions } from '@/components/pages/customer/customer-transactions';
import { CustomerSettings } from '@/components/pages/customer/customer-settings';
import { CustomerTransfers } from '@/components/pages/customer/customer-transfers';
import { CustomerReferrals } from '@/components/pages/customer/customer-referrals';
import { AgentDashboard } from '@/components/pages/agent/agent-dashboard';
import { AgentCollections } from '@/components/pages/agent/agent-collections';
import { AgentCustomers } from '@/components/pages/agent/agent-customers';
import { AgentCommissions } from '@/components/pages/agent/agent-commissions';
import { AgentSettings } from '@/components/pages/agent/agent-settings';
import { AdminDashboard } from '@/components/pages/admin/admin-dashboard';
import { AdminUsers } from '@/components/pages/admin/admin-users';
import { AdminLoans } from '@/components/pages/admin/admin-loans';
import { AdminAgents } from '@/components/pages/admin/admin-agents';
import { AdminSusuGroups } from '@/components/pages/admin/admin-susu-groups';
import { AdminAnalytics } from '@/components/pages/admin/admin-analytics';
import { AdminCompliance } from '@/components/pages/admin/admin-compliance';
import { AdminKYCVerification } from '@/components/pages/admin/admin-kyc-verification';
import { AdminSettings } from '@/components/pages/admin/admin-settings';
import { TreasurerDashboard } from '@/components/pages/treasurer/treasurer-dashboard';
import { TreasurerGroups } from '@/components/pages/treasurer/treasurer-groups';
import { TreasurerPayouts } from '@/components/pages/treasurer/treasurer-payouts';
import { TreasurerMembers } from '@/components/pages/treasurer/treasurer-members';
import { TreasurerReports } from '@/components/pages/treasurer/treasurer-reports';
import { TreasurerSettings } from '@/components/pages/treasurer/treasurer-settings';
// New module imports
import { AdminPayroll } from '@/components/pages/admin/admin-payroll';
import { AdminSSNIT } from '@/components/pages/admin/admin-ssnit';
import { AdminTax } from '@/components/pages/admin/admin-tax';
import { CustomerAirtime } from '@/components/pages/customer/customer-airtime';
import { CustomerBills } from '@/components/pages/customer/customer-bills';
import { CustomerBudgeting } from '@/components/pages/customer/customer-budgeting';
import { CustomerUssd } from '@/components/pages/customer/customer-ussd';
// Staff portals
import { BranchManagerDashboard } from '@/components/pages/branch-manager/branch-manager-dashboard';
import { BranchManagerStaff } from '@/components/pages/branch-manager/branch-manager-staff';
import { BranchManagerLoanApprovals } from '@/components/pages/branch-manager/branch-manager-loan-approvals';
import { BranchManagerTargets } from '@/components/pages/branch-manager/branch-manager-targets';
import { LoanOfficerDashboard } from '@/components/pages/loan-officer/loan-officer-dashboard';
import { LoanOfficerPipeline } from '@/components/pages/loan-officer/loan-officer-pipeline';
import { LoanOfficerAppraisals } from '@/components/pages/loan-officer/loan-officer-appraisals';
import { LoanOfficerPortfolio } from '@/components/pages/loan-officer/loan-officer-portfolio';
import { TellerDashboard } from '@/components/pages/teller/teller-dashboard';
import { TellerCounter } from '@/components/pages/teller/teller-counter';
import { TellerReconciliation } from '@/components/pages/teller/teller-reconciliation';
import { TellerVault } from '@/components/pages/teller/teller-vault';
import { FieldSupervisorDashboard } from '@/components/pages/field-supervisor/field-supervisor-dashboard';
import { FieldSupervisorAgents } from '@/components/pages/field-supervisor/field-supervisor-agents';
import { FieldSupervisorRoutes } from '@/components/pages/field-supervisor/field-supervisor-routes';
import { FieldSupervisorSpotChecks } from '@/components/pages/field-supervisor/field-supervisor-spot-checks';
import { AccountantDashboard } from '@/components/pages/accountant/accountant-dashboard';
import { AccountantLedger } from '@/components/pages/accountant/accountant-ledger';
import { AccountantStatements } from '@/components/pages/accountant/accountant-statements';
import { AccountantReconciliation } from '@/components/pages/accountant/accountant-reconciliation';
import { ComplianceDashboard } from '@/components/pages/compliance-officer/compliance-dashboard';
import { ComplianceAmlAlerts } from '@/components/pages/compliance-officer/compliance-aml-alerts';
import { ComplianceStrReports } from '@/components/pages/compliance-officer/compliance-str-reports';
import { ComplianceBogReturns } from '@/components/pages/compliance-officer/compliance-bog-returns';
import { NotificationPanel, agentNotifications, adminNotifications, treasurerNotifications } from '@/components/shared/notification-panel';
import { SusuAiChat } from '@/components/shared/susu-ai-chat';
import { StaffSettings } from '@/components/shared/staff-settings';
import { PageGuideAi } from '@/components/shared/page-guide-ai';
import { staffNotifications } from '@/lib/staff-data';
import { PwaProvider } from '@/components/shared/pwa-provider';

import type { LucideIcon } from 'lucide-react';

// ---- Types ----
interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
}

// ---- Navigation Configs ----
const customerNavItems: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'susu', label: 'Susu', icon: PiggyBank },
  { id: 'loans', label: 'Loans', icon: Landmark },
  { id: 'wallet', label: 'Wallet', icon: Wallet },
  { id: 'transfers', label: 'Transfer', icon: SendHorizontal },
  { id: 'budgeting', label: 'Budget', icon: PieChart },
  { id: 'airtime', label: 'Airtime', icon: Smartphone },
  { id: 'bills', label: 'Bills', icon: Zap },
  { id: 'ussd', label: 'USSD *713#', icon: Calculator },
  { id: 'referrals', label: 'Refer', icon: UserPlus },
  { id: 'transactions', label: 'History', icon: ArrowLeftRight },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'manual', label: 'Help & Manual', icon: LifeBuoy },
];

const agentNavItems: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'collections', label: 'Collections', icon: Route },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'commissions', label: 'Commissions', icon: BadgeDollarSign },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'manual', label: 'Help & Manual', icon: LifeBuoy },
];

const adminNavItems: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'loans', label: 'Loans', icon: Landmark },
  { id: 'agents', label: 'Agents', icon: Building2 },
  { id: 'susu-groups', label: 'Susu', icon: UsersRound },
  { id: 'payroll', label: 'Payroll', icon: Banknote },
  { id: 'ssnit', label: 'SSNIT', icon: Receipt },
  { id: 'tax', label: 'Tax & GRA', icon: Calculator },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'kyc-verification', label: 'KYC Verification', icon: ShieldCheck },
  { id: 'compliance', label: 'Compliance', icon: ShieldAlert },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'manual', label: 'Help & Manual', icon: LifeBuoy },
];

const treasurerNavItems: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'groups', label: 'Groups', icon: UsersRound },
  { id: 'payouts', label: 'Payouts', icon: Gift },
  { id: 'members', label: 'Members', icon: Users },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'manual', label: 'Help & Manual', icon: LifeBuoy },
];

const branchManagerNavItems: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'staff', label: 'Staff', icon: UserCog },
  { id: 'loan-approvals', label: 'Approvals', icon: ClipboardCheck },
  { id: 'targets', label: 'Targets', icon: Target },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'manual', label: 'Help & Manual', icon: LifeBuoy },
];

const loanOfficerNavItems: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'pipeline', label: 'Pipeline', icon: ClipboardList },
  { id: 'appraisals', label: 'Appraisals', icon: UserSearch },
  { id: 'portfolio', label: 'Portfolio', icon: Briefcase },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'manual', label: 'Help & Manual', icon: LifeBuoy },
];

const tellerNavItems: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'counter', label: 'Counter', icon: Users },
  { id: 'reconciliation', label: 'Reconcile', icon: Scale },
  { id: 'vault', label: 'Vault', icon: Vault },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'manual', label: 'Help & Manual', icon: LifeBuoy },
];

const fieldSupervisorNavItems: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'agents', label: 'Agents', icon: Radio },
  { id: 'routes', label: 'Routes', icon: RouteIcon },
  { id: 'spot-checks', label: 'Spot Checks', icon: ClipboardCheck },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'manual', label: 'Help & Manual', icon: LifeBuoy },
];

const accountantNavItems: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'ledger', label: 'Ledger', icon: BookOpen },
  { id: 'statements', label: 'Statements', icon: FileSpreadsheet },
  { id: 'reconciliation', label: 'Reconcile', icon: Scale },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'manual', label: 'Help & Manual', icon: LifeBuoy },
];

const complianceNavItems: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'aml-alerts', label: 'AML Alerts', icon: ShieldAlert },
  { id: 'str-reports', label: 'STR Register', icon: FileWarning },
  { id: 'bog-returns', label: 'BoG Returns', icon: LandmarkIcon },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'manual', label: 'Help & Manual', icon: LifeBuoy },
];

const portalLabels: Record<string, string> = {
  customer: 'Customer Portal',
  agent: 'Agent Portal',
  admin: 'Admin Portal',
  treasurer: 'Treasurer Portal',
  'branch-manager': 'Branch Manager Portal',
  'loan-officer': 'Loan Officer Portal',
  teller: 'Teller Portal',
  'field-supervisor': 'Field Supervisor Portal',
  accountant: 'Accountant Portal',
  'compliance-officer': 'Compliance Portal',
};

const portalRoles: Record<string, string> = {
  customer: 'Customer',
  agent: 'Field Agent',
  admin: 'System Admin',
  treasurer: 'Group Treasurer',
  'branch-manager': 'Branch Manager',
  'loan-officer': 'Loan Officer',
  teller: 'Teller / Cashier',
  'field-supervisor': 'Field Supervisor',
  accountant: 'Accountant',
  'compliance-officer': 'Compliance Officer',
};

// Bottom tabs: first N items shown in bottom bar, rest in "More" drawer
function getBottomTabs(navItems: NavItem[], portal: string): BottomTabItem[] {
  const maxTabs = portal === 'admin' ? 4 : portal === 'customer' ? 5 : 4;
  return navItems.slice(0, maxTabs).map(item => ({
    id: item.id,
    label: item.label,
    icon: item.icon,
  }));
}

function getDrawerOnlyItems(navItems: NavItem[], portal: string): NavItem[] {
  const maxTabs = portal === 'admin' ? 4 : portal === 'customer' ? 5 : 4;
  return navItems.slice(maxTabs);
}

// ---- Helpers ----
function getNavItems(portal: string): NavItem[] {
  switch (portal) {
    case 'customer': return customerNavItems;
    case 'agent': return agentNavItems;
    case 'admin': return adminNavItems;
    case 'treasurer': return treasurerNavItems;
    case 'branch-manager': return branchManagerNavItems;
    case 'loan-officer': return loanOfficerNavItems;
    case 'teller': return tellerNavItems;
    case 'field-supervisor': return fieldSupervisorNavItems;
    case 'accountant': return accountantNavItems;
    case 'compliance-officer': return complianceNavItems;
    default: return [];
  }
}

// ---- Desktop Sidebar Content ----
function DesktopSidebar({ portal, activePage, user, onNavigate, setLogoutDialogOpen, collapsed, onToggleCollapse }: {
  portal: string; activePage: string; user: { name: string; email?: string };
  onNavigate: (page: string) => void; setLogoutDialogOpen: (open: boolean) => void;
  collapsed: boolean; onToggleCollapse: () => void;
}) {
  const navItems = getNavItems(portal);
  const initials = getInitials(user.name);
  const userRole = portalRoles[portal] || '';

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Logo header */}
      <div className={`flex items-center gap-3 h-16 border-b safe-area-top shrink-0 ${collapsed ? 'px-3 justify-center' : 'px-6'}`}>
        <div className="flex items-center justify-center h-9 w-9 rounded-lg bg-primary/10 shrink-0">
          <Landmark className="h-5 w-5 text-primary" />
        </div>
        {!collapsed && (
          <div className="flex-1 min-w-0 overflow-hidden">
            <h1 className="font-bold text-lg leading-tight tracking-tight">iSusuPro</h1>
            <p className="text-[11px] text-muted-foreground">{portalLabels[portal]}</p>
          </div>
        )}
      </div>

      {/* Nav items */}
      <ScrollArea className="flex-1 min-h-0">
        <nav className={`space-y-0.5 ${collapsed ? 'p-2' : 'p-3'}`}>
          {navItems.map((item) => {
            const isActive = activePage === item.id;
            const Icon = item.icon;
            return (
              <Tooltip key={item.id}>
                <TooltipTrigger asChild>
                  <button
                    onClick={() => onNavigate(item.id)}
                    className={`touch-target relative w-full flex items-center gap-3 py-2.5 rounded-lg text-sm transition-all duration-150 cursor-pointer ${
                      collapsed ? 'px-0 justify-center' : 'px-3'
                    } ${
                      isActive
                        ? 'bg-primary/10 text-primary font-medium'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                    }`}
                  >
                    {isActive && !collapsed && (
                      <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 bg-primary rounded-r-full" />
                    )}
                    <Icon className={`h-[18px] w-[18px] shrink-0 ${isActive ? 'stroke-[2.2px]' : ''}`} />
                    {!collapsed && <span>{item.label}</span>}
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right" sideOffset={8}>
                  {item.label}
                </TooltipContent>
              </Tooltip>
            );
          })}
        </nav>
      </ScrollArea>

      {/* Collapse toggle + User footer */}
      <div className={`border-t shrink-0 ${collapsed ? 'p-2' : 'p-3'}`}>
        {/* Collapse/expand toggle */}
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              onClick={onToggleCollapse}
              className={`touch-target w-full flex items-center gap-3 py-2 rounded-lg text-sm text-muted-foreground hover:bg-muted hover:text-foreground transition-all duration-150 cursor-pointer ${
                collapsed ? 'px-0 justify-center' : 'px-3'
              }`}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed
                ? <PanelLeftOpen className="h-[18px] w-[18px] shrink-0" />
                : <>
                    <PanelLeftClose className="h-[18px] w-[18px] shrink-0" />
                    <span>Collapse</span>
                  </>
              }
            </button>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={8}>
            {collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          </TooltipContent>
        </Tooltip>

        {/* User info */}
        <div className={`flex items-center gap-3 py-2 ${collapsed ? 'px-0 justify-center' : 'px-3'}`}>
          <Avatar className="h-9 w-9 shrink-0">
            <AvatarFallback className="bg-primary/10 text-primary text-sm font-semibold">{initials}</AvatarFallback>
          </Avatar>
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <p className="font-medium text-sm truncate">{user.name}</p>
              <p className="text-xs text-muted-foreground truncate">{userRole}</p>
            </div>
          )}
          {!collapsed && (
            <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" onClick={() => setLogoutDialogOpen(true)}>
              <LogOut className="h-4 w-4" />
            </Button>
          )}
        </div>
        {collapsed && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                onClick={() => setLogoutDialogOpen(true)}
                className="touch-target w-full flex items-center justify-center py-2 rounded-lg text-sm text-muted-foreground hover:bg-muted hover:text-foreground transition-all duration-150 cursor-pointer"
                aria-label="Sign out"
              >
                <LogOut className="h-[18px] w-[18px]" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" sideOffset={8}>Sign out</TooltipContent>
          </Tooltip>
        )}
      </div>
    </div>
  );
}

// ---- Mobile Drawer Content ----
function MobileDrawerContent({ portal, activePage, user, onNavigate, setLogoutDialogOpen, onClose }: {
  portal: string; activePage: string; user: { name: string; email?: string; phone?: string };
  onNavigate: (page: string) => void; setLogoutDialogOpen: (open: boolean) => void; onClose: () => void;
}) {
  const navItems = getNavItems(portal);
  const initials = getInitials(user.name);
  const userRole = portalRoles[portal] || '';

  return (
    <div className="flex flex-col h-full overflow-hidden bg-background">
      {/* Header with safe area */}
      <div className="safe-area-top flex items-center justify-between px-4 h-14 border-b shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center h-8 w-8 rounded-lg bg-primary/10">
            <Landmark className="h-4.5 w-4.5 text-primary" />
          </div>
          <div>
            <h1 className="font-bold text-base leading-tight">iSusuPro</h1>
            <p className="text-[10px] text-muted-foreground">{portalLabels[portal]}</p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="touch-target flex items-center justify-center h-10 w-10 -mr-2 rounded-full hover:bg-muted transition-colors"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* User Profile Card */}
      <div className="px-4 py-4 shrink-0">
        <div className="flex items-center gap-3 p-3 rounded-xl bg-muted/50">
          <Avatar className="h-12 w-12">
            <AvatarFallback className="bg-primary text-primary-foreground text-base font-bold">{initials}</AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-sm truncate">{user.name}</p>
            <p className="text-xs text-muted-foreground truncate">{userRole}</p>
            {user.phone && (
              <p className="text-xs text-muted-foreground truncate">{user.phone}</p>
            )}
          </div>
        </div>
      </div>

      {/* Nav Items */}
      <ScrollArea className="flex-1 min-h-0">
        <nav aria-label="Mobile portal navigation" className="px-3 space-y-0.5 pb-4">
          {navItems.map((item) => {
            const isActive = activePage === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => { onNavigate(item.id); onClose(); }}
                className={`touch-target w-full flex items-center gap-3 px-3 py-3 rounded-xl text-sm transition-all duration-150 ${
                  isActive
                    ? 'bg-primary/10 text-primary font-semibold'
                    : 'text-foreground hover:bg-muted'
                }`}
              >
                <div className={`flex items-center justify-center h-9 w-9 rounded-lg shrink-0 ${
                  isActive ? 'bg-primary/15' : 'bg-muted'
                }`}>
                  <Icon className={`h-[18px] w-[18px] ${isActive ? 'text-primary' : 'text-muted-foreground'}`} />
                </div>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </ScrollArea>

      {/* Logout */}
      <div className="border-t px-4 py-3 safe-area-bottom">
        <button
          onClick={() => { onNavigate('dashboard'); onClose(); setLogoutDialogOpen(true); }}
          className="touch-target w-full flex items-center gap-3 px-3 py-3 rounded-xl text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors"
        >
          <div className="flex items-center justify-center h-9 w-9 rounded-lg bg-destructive/10">
            <LogOut className="h-[18px] w-[18px]" />
          </div>
          <span>Logout</span>
        </button>
      </div>
    </div>
  );
}

// ---- Page Transition Wrapper ----
function PageTransition({ children, pageKey }: { children: React.ReactNode; pageKey: string }) {
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={pageKey}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: 0.2, ease: 'easeOut' as const }}
        className="h-full min-w-0 w-full"
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

// ---- Main AppLayout ----
export function AppLayout() {
  const { currentPortal, sidebarOpen, toggleSidebar, setSidebarOpen, logout } = useNavigationStore();
  const { theme, setTheme } = useTheme();

  // Get store data (all hooks must be called unconditionally)
  const customerStore = useCustomerStore();
  const agentStore = useAgentStore();
  const adminStore = useAdminStore();
  const treasurerStore = useTreasurerStore();
  const branchManagerStore = useBranchManagerStore();
  const loanOfficerStore = useLoanOfficerStore();
  const tellerStore = useTellerStore();
  const fieldSupervisorStore = useFieldSupervisorStore();
  const accountantStore = useAccountantStore();
  const complianceStore = useComplianceStore();

  // Logout confirmation dialog state
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);

  // More menu (action sheet for overflow nav items)
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  // Notification panel state (must be before any conditional return - Rules of Hooks)
  const [notificationOpen, setNotificationOpen] = useState(false);

  // AI Page Guide state (sparkles button in the header, all portals)
  const [guideOpen, setGuideOpen] = useState(false);

  // Desktop sidebar collapse state (persisted to localStorage)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    if (typeof window === 'undefined') return false;
    try { return localStorage.getItem('sidebar_collapsed') === 'true'; } catch { return false; }
  });
  const toggleSidebarCollapse = React.useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try { localStorage.setItem('sidebar_collapsed', String(next)); } catch {}
      return next;
    });
  }, []);

  // Keyboard shortcut: Ctrl+B / Cmd+B toggles sidebar collapse
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'b') {
        e.preventDefault();
        toggleSidebarCollapse();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleSidebarCollapse]);

  // Per-page document title (one effect; resolves the active page label from nav configs)
  const portalActivePages: Record<string, string> = {
    customer: customerStore.activePage,
    agent: agentStore.activePage,
    admin: adminStore.activePage,
    treasurer: treasurerStore.activePage,
    'branch-manager': branchManagerStore.activePage,
    'loan-officer': loanOfficerStore.activePage,
    teller: tellerStore.activePage,
    'field-supervisor': fieldSupervisorStore.activePage,
    accountant: accountantStore.activePage,
    'compliance-officer': complianceStore.activePage,
  };
  const activePageKey = currentPortal ? `${currentPortal}:${portalActivePages[currentPortal] ?? ''}` : '';
  React.useEffect(() => {
    const sep = activePageKey.indexOf(':');
    const portal = sep > 0 ? activePageKey.slice(0, sep) : '';
    const page = sep > 0 ? activePageKey.slice(sep + 1) : '';
    const label = portal && page
      ? (getNavItems(portal).find(n => n.id === page)?.label
        ?? page.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()))
      : '';
    document.title = label
      ? `${label} · iSusuPro Ghana`
      : 'iSusuPro Ghana — Micro Finance & Susu Platform';
  }, [activePageKey]);

  // Deep link: /?page=<id> jumps straight to that page after login (used by
  // the standalone /manual tab's "Open this page in the app" button).
  React.useEffect(() => {
    if (!currentPortal) return;
    try {
      const page = new URLSearchParams(window.location.search).get('page');
      if (!page) return;
      const stores: Record<string, { setActivePage: (p: string) => void }> = {
        customer: customerStore,
        agent: agentStore,
        admin: adminStore,
        treasurer: treasurerStore,
        'branch-manager': branchManagerStore,
        'loan-officer': loanOfficerStore,
        teller: tellerStore,
        'field-supervisor': fieldSupervisorStore,
        accountant: accountantStore,
        'compliance-officer': complianceStore,
      };
      const target = stores[currentPortal];
      const known = getNavItems(currentPortal).some((n) => n.id === page);
      if (target && known) target.setActivePage(page);
      window.history.replaceState({}, '', '/');
    } catch { /* SSR / private mode */ }
  }, [currentPortal]);

  // Repair stale persisted navigation: the manual is a standalone /manual
  // tab now, but the persisted staff stores can still carry
  // activePage === 'manual' from a pre-standalone session. Reset those to
  // the dashboard so the manual can never render inside the app chrome.
  React.useEffect(() => {
    const stores: Record<string, { setActivePage: (p: string) => void }> = {
      customer: customerStore,
      agent: agentStore,
      admin: adminStore,
      treasurer: treasurerStore,
      'branch-manager': branchManagerStore,
      'loan-officer': loanOfficerStore,
      teller: tellerStore,
      'field-supervisor': fieldSupervisorStore,
      accountant: accountantStore,
      'compliance-officer': complianceStore,
    };
    Object.entries(portalActivePages).forEach(([portal, page]) => {
      if (page === 'manual') stores[portal]?.setActivePage('dashboard');
    });
  }, [activePageKey]);

  // Login state
  if (!currentPortal) {
    return <LoginPage />;
  }

  // Store resolution
  const storeMap: Record<string, { activePage: string; user: { name: string; email?: string; phone?: string; branch?: string }; setActivePage: (page: string) => void }> = {
    customer: customerStore,
    agent: agentStore,
    admin: adminStore,
    treasurer: treasurerStore,
    'branch-manager': branchManagerStore,
    'loan-officer': loanOfficerStore,
    teller: tellerStore,
    'field-supervisor': fieldSupervisorStore,
    accountant: accountantStore,
    'compliance-officer': complianceStore,
  };
  const store = storeMap[currentPortal];
  if (!store) return <LoginPage />;
  // Staff stores persist their whole state, so a session from before the
  // manual became a standalone /manual tab can rehydrate with
  // activePage === 'manual' — no longer an in-app page. Sanitize here (the
  // effect above repairs the persisted value).
  const activePage = store.activePage === 'manual' ? 'dashboard' : store.activePage;
  const user = store.user;
  const initials = getInitials(user.name);
  const navItems = getNavItems(currentPortal);
  const pageTitle = navItems.find(n => n.id === activePage)?.label || 'Dashboard';

  // Bottom tabs (subset of nav for mobile tab bar)
  const bottomTabs = getBottomTabs(navItems, currentPortal);

  // Notification count — dynamically computed from exported notification arrays
  const notificationCount = (() => {
    switch (currentPortal) {
      case 'customer':
        return customerStore.notifications.filter(n => !n.read).length;
      case 'agent':
        return agentNotifications.filter(n => !n.read).length;
      case 'admin':
        return adminNotifications.filter(n => !n.read).length;
      case 'treasurer':
        return treasurerNotifications.filter(n => !n.read).length;
      default:
        return (staffNotifications[currentPortal] ?? []).filter(n => !n.read).length;
    }
  })();

  // Navigation handler
  const handleNavigate = (page: string) => {
    // The manual is a standalone tab at /manual — no app navigation.
    if (page === 'manual') {
      window.open('/manual', '_blank');
      setSidebarOpen(false);
      return;
    }
    store.setActivePage(page);
    setSidebarOpen(false);
  };

  // Render current page
  const renderCurrentPage = () => {
    switch (currentPortal) {
      case 'customer':
        switch (activePage) {
          case 'dashboard': return <CustomerDashboard />;
          case 'susu': return <CustomerSusu />;
          case 'loans': return <CustomerLoans />;
          case 'wallet': return <CustomerWallet />;
          case 'airtime': return <CustomerAirtime />;
          case 'bills': return <CustomerBills />;
          case 'transfers': return <CustomerTransfers />;
          case 'budgeting': return <CustomerBudgeting />;
          case 'ussd': return <CustomerUssd />;
          case 'referrals': return <CustomerReferrals />;
          case 'transactions': return <CustomerTransactions />;
          case 'settings': return <CustomerSettings />;
          default: return <CustomerDashboard />;
        }
      case 'agent':
        switch (activePage) {
          case 'dashboard': return <AgentDashboard />;
          case 'collections': return <AgentCollections />;
          case 'customers': return <AgentCustomers />;
          case 'commissions': return <AgentCommissions />;
          case 'settings': return <AgentSettings />;
          default: return <AgentDashboard />;
        }
      case 'admin':
        switch (activePage) {
          case 'dashboard': return <AdminDashboard />;
          case 'users': return <AdminUsers />;
          case 'loans': return <AdminLoans />;
          case 'agents': return <AdminAgents />;
          case 'susu-groups': return <AdminSusuGroups />;
          case 'payroll': return <AdminPayroll />;
          case 'ssnit': return <AdminSSNIT />;
          case 'tax': return <AdminTax />;
          case 'analytics': return <AdminAnalytics />;
          case 'kyc-verification': return <AdminKYCVerification />;
          case 'compliance': return <AdminCompliance />;
          case 'settings': return <AdminSettings />;
          default: return <AdminDashboard />;
        }
      case 'treasurer':
        switch (activePage) {
          case 'dashboard': return <TreasurerDashboard />;
          case 'groups': return <TreasurerGroups />;
          case 'payouts': return <TreasurerPayouts />;
          case 'members': return <TreasurerMembers />;
          case 'reports': return <TreasurerReports />;
          case 'settings': return <TreasurerSettings />;
          default: return <TreasurerDashboard />;
        }
      case 'branch-manager':
        switch (activePage) {
          case 'dashboard': return <BranchManagerDashboard />;
          case 'staff': return <BranchManagerStaff />;
          case 'loan-approvals': return <BranchManagerLoanApprovals />;
          case 'targets': return <BranchManagerTargets />;
          case 'settings': return <StaffSettings portal={currentPortal} userName={user.name} userEmail={user.email ?? ''} userPhone={user.phone ?? ''} branch={user.branch ?? ''} />;
          default: return <BranchManagerDashboard />;
        }
      case 'loan-officer':
        switch (activePage) {
          case 'dashboard': return <LoanOfficerDashboard />;
          case 'pipeline': return <LoanOfficerPipeline />;
          case 'appraisals': return <LoanOfficerAppraisals />;
          case 'portfolio': return <LoanOfficerPortfolio />;
          case 'settings': return <StaffSettings portal={currentPortal} userName={user.name} userEmail={user.email ?? ''} userPhone={user.phone ?? ''} branch={user.branch ?? ''} />;
          default: return <LoanOfficerDashboard />;
        }
      case 'teller':
        switch (activePage) {
          case 'dashboard': return <TellerDashboard />;
          case 'counter': return <TellerCounter />;
          case 'reconciliation': return <TellerReconciliation />;
          case 'vault': return <TellerVault />;
          case 'settings': return <StaffSettings portal={currentPortal} userName={user.name} userEmail={user.email ?? ''} userPhone={user.phone ?? ''} branch={user.branch ?? ''} />;
          default: return <TellerDashboard />;
        }
      case 'field-supervisor':
        switch (activePage) {
          case 'dashboard': return <FieldSupervisorDashboard />;
          case 'agents': return <FieldSupervisorAgents />;
          case 'routes': return <FieldSupervisorRoutes />;
          case 'spot-checks': return <FieldSupervisorSpotChecks />;
          case 'settings': return <StaffSettings portal={currentPortal} userName={user.name} userEmail={user.email ?? ''} userPhone={user.phone ?? ''} branch={user.branch ?? ''} />;
          default: return <FieldSupervisorDashboard />;
        }
      case 'accountant':
        switch (activePage) {
          case 'dashboard': return <AccountantDashboard />;
          case 'ledger': return <AccountantLedger />;
          case 'statements': return <AccountantStatements />;
          case 'reconciliation': return <AccountantReconciliation />;
          case 'settings': return <StaffSettings portal={currentPortal} userName={user.name} userEmail={user.email ?? ''} userPhone={user.phone ?? ''} branch={user.branch ?? ''} />;
          default: return <AccountantDashboard />;
        }
      case 'compliance-officer':
        switch (activePage) {
          case 'dashboard': return <ComplianceDashboard />;
          case 'aml-alerts': return <ComplianceAmlAlerts />;
          case 'str-reports': return <ComplianceStrReports />;
          case 'bog-returns': return <ComplianceBogReturns />;
          case 'settings': return <StaffSettings portal={currentPortal} userName={user.name} userEmail={user.email ?? ''} userPhone={user.phone ?? ''} branch={user.branch ?? ''} />;
          default: return <ComplianceDashboard />;
        }
      default: return <LoginPage />;
    }
  };

  // Has bottom nav on mobile
  const hasBottomNav = bottomTabs.length > 0;

  return (
    <div className="flex h-[100dvh] w-full max-w-full overflow-hidden bg-background">
      {/* ============ Desktop Sidebar (lg+) ============ */}
      <aside
        className={`hidden lg:flex lg:flex-col border-r bg-sidebar shrink-0 transition-[width] duration-200 ease-linear ${
          sidebarCollapsed ? 'lg:w-16 xl:w-16' : 'lg:w-64 xl:w-72'
        }`}
      >
        <DesktopSidebar
          portal={currentPortal}
          activePage={activePage}
          user={{ name: user.name, email: user.email }}
          onNavigate={handleNavigate}
          setLogoutDialogOpen={setLogoutDialogOpen}
          collapsed={sidebarCollapsed}
          onToggleCollapse={toggleSidebarCollapse}
        />
      </aside>

      {/* ============ Main Content Area ============ */}
      <main className="flex-1 flex flex-col overflow-hidden min-w-0">
        {/* ---- Desktop Top Bar (lg+) ---- */}
        <header className="hidden lg:flex h-16 border-b items-center px-6 gap-4 bg-background shrink-0 safe-area-top">
          <h2 className="font-semibold text-lg">{pageTitle}</h2>
          <div className="flex-1" />
          <div className="flex items-center gap-1">
            {/* AI Page Guide */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" className="touch-target" onClick={() => setGuideOpen(true)} aria-label="AI page guide">
                  <Sparkles className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">AI Guide — explain this page</TooltipContent>
            </Tooltip>

            {/* Notification bell */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" className="relative touch-target" onClick={() => setNotificationOpen(true)}>
                  <Bell className="h-5 w-5" />
                  {notificationCount > 0 && (
                    <Badge className="absolute -top-1 -right-1 h-5 w-5 rounded-full p-0 flex items-center justify-center text-[10px] font-bold border-2 border-background">
                      {notificationCount > 99 ? '99+' : notificationCount}
                    </Badge>
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{notificationCount > 0 ? `${notificationCount} unread` : 'No notifications'}</TooltipContent>
            </Tooltip>

            {/* Dark mode */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} className="touch-target">
                  <Sun className="h-5 w-5 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
                  <Moon className="absolute h-5 w-5 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{theme === 'dark' ? 'Light mode' : 'Dark mode'}</TooltipContent>
            </Tooltip>

            {/* User dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="flex items-center gap-2 px-2">
                  <Avatar className="h-8 w-8">
                    <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">{initials}</AvatarFallback>
                  </Avatar>
                  <div className="text-left">
                    <p className="text-sm font-medium leading-tight">{user.name}</p>
                    <p className="text-xs text-muted-foreground leading-tight">{portalRoles[currentPortal]}</p>
                  </div>
                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <div className="px-2 py-1.5">
                  <p className="text-sm font-medium">{user.name}</p>
                  <p className="text-xs text-muted-foreground">{user.email}</p>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => handleNavigate('settings')}>
                  <Settings className="mr-2 h-4 w-4" />Settings
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setLogoutDialogOpen(true)} className="text-red-600 focus:text-red-600 dark:text-red-400">
                  <LogOut className="mr-2 h-4 w-4" />Logout
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* ---- Mobile Header (below lg) ---- */}
        <div className="lg:hidden safe-area-top sticky top-0 z-30 bg-background/95 backdrop-blur-lg border-b border-border/50 shrink-0 mobile-header-shadow relative">
          <div className="flex items-center h-12 px-3 gap-2">
            {/* Drawer toggle */}
            <button
              onClick={toggleSidebar}
              className="touch-target flex items-center justify-center -ml-1 h-10 w-10 rounded-full hover:bg-muted transition-colors"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Logo */}
            <div className="flex items-center gap-1.5 flex-1 min-w-0">
              <div className="flex items-center justify-center h-7 w-7 rounded-md bg-primary/10 shrink-0">
                <Landmark className="h-4 w-4 text-primary" />
              </div>
              <h1 className="font-bold text-sm truncate">iSusuPro</h1>
            </div>

            {/* Right actions */}
            <div className="flex items-center gap-0.5 shrink-0">
              {/* AI Page Guide */}
              <button
                aria-label="AI page guide"
                className="touch-target relative flex items-center justify-center h-10 w-10 rounded-full hover:bg-muted transition-colors"
                onClick={() => setGuideOpen(true)}
              >
                <Sparkles className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              </button>

              {/* Notifications */}
              <button
                aria-label="Notifications"
                className="touch-target relative flex items-center justify-center h-10 w-10 rounded-full hover:bg-muted transition-colors"
                onClick={() => setNotificationOpen(true)}
              >
                <Bell className="h-5 w-5" />
                {notificationCount > 0 && (
                  <span className="absolute top-1 right-1 h-4 min-w-[16px] px-1 flex items-center justify-center rounded-full bg-destructive text-[9px] font-bold text-white">
                    {notificationCount > 9 ? '9+' : notificationCount}
                  </span>
                )}
              </button>

              {/* Dark mode toggle */}
              <button
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                aria-label="Toggle theme"
                className="touch-target flex items-center justify-center h-10 w-10 rounded-full hover:bg-muted transition-colors"
              >
                <Sun className="h-[18px] w-[18px] rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
                <Moon className="absolute h-[18px] w-[18px] rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
              </button>

              {/* User avatar */}
              <button
                onClick={toggleSidebar}
                aria-label="Account menu"
                className="touch-target flex items-center justify-center -mr-1"
              >
                <Avatar className="h-8 w-8 border-2 border-primary/20">
                  <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">{initials}</AvatarFallback>
                </Avatar>
              </button>
            </div>
          </div>
        </div>

        <div role="note" className="shrink-0 border-b border-amber-200 bg-amber-50 px-3 py-1 text-center text-[11px] font-medium leading-tight text-amber-950 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">QA preview · Sample data only · Financial operations disabled</div>

        {/* ---- Page Content ---- */}
        <div data-testid="portal-scroll" className={`flex-1 min-w-0 w-full max-w-full overflow-y-auto overflow-x-hidden no-pull-refresh ${
          hasBottomNav ? 'pb-20 lg:pb-0' : ''
        }`}>
          <div data-testid="portal-page" data-page={activePage} className="isusu-page-content min-w-0 px-3 py-4 md:px-6 md:py-6 lg:px-8 lg:py-6 xl:px-10 max-w-7xl mx-auto w-full">
            {/* Desktop page title (shown in top bar on mobile) */}
            <h2 className="hidden lg:block font-semibold text-xl mb-5">{pageTitle}</h2>
            <PageTransition pageKey={activePage}>
              {renderCurrentPage()}
            </PageTransition>
          </div>
        </div>
      </main>

      {/* ============ Mobile Bottom Tab Bar (below lg) ============ */}
      {hasBottomNav && (
        <BottomTabBar
          items={bottomTabs}
          activeId={activePage}
          onTabChange={handleNavigate}
          extraItem={
            getDrawerOnlyItems(navItems, currentPortal).length > 0
              ? { id: '__more__', label: 'More', icon: MoreHorizontal, badge: undefined }
              : undefined
          }
          onExtraTabClick={getDrawerOnlyItems(navItems, currentPortal).length > 0 ? () => setMoreMenuOpen(true) : undefined}
        />
      )}

      {/* ============ More Menu Action Sheet ============ */}
      <ActionSheet
        open={moreMenuOpen}
        onClose={() => setMoreMenuOpen(false)}
        title="More Options"
        items={getDrawerOnlyItems(navItems, currentPortal).map(item => ({
          label: item.label,
          icon: item.icon as LucideIcon,
          onClick: () => handleNavigate(item.id),
        }))}
      />

      {/* ============ Notification Panel ============ */}
      <NotificationPanel
        open={notificationOpen}
        onClose={() => setNotificationOpen(false)}
        portal={currentPortal}
      />

      {/* ============ Mobile Drawer ============ */}
      <MobileDrawer
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        title="Navigation menu"
      >
        {/* Swipe-back gesture hint */}
        <div className="drawer-edge-indicator" />
        <MobileDrawerContent
          portal={currentPortal}
          activePage={activePage}
          user={user}
          onNavigate={handleNavigate}
          setLogoutDialogOpen={setLogoutDialogOpen}
          onClose={() => setSidebarOpen(false)}
        />
      </MobileDrawer>

      {/* Logout Confirmation Dialog */}
      <AlertDialog open={logoutDialogOpen} onOpenChange={setLogoutDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign Out</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to sign out of your {portalLabels[currentPortal]}? You will need to enter your phone and PIN to sign back in.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={logout} className="bg-destructive text-white hover:bg-destructive/90">
              Sign Out
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* AI Page Guide — explains the current page, all portals */}
      <PageGuideAi
        portal={currentPortal}
        portalLabel={portalLabels[currentPortal]}
        pageId={activePage}
        pageTitle={pageTitle}
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        onOpenManual={() => { setGuideOpen(false); handleNavigate('manual'); }}
      />

      {/* Susu AI — floating intelligent assistant (all portals) */}
      <SusuAiChat />

      {/* PWA — service worker, install banner & update prompt (suppressed inside Capacitor/Tauri) */}
      <PwaProvider />
    </div>
  );
}
