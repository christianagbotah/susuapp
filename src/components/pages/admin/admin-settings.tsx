'use client';

import { useState, useEffect, useRef } from 'react';
import {apiFetch,getApiToken} from '@/lib/api-client';
import { useAdminStore, useConfigStore } from '@/store/app-store';
import { getInitials, formatPhoneGH, formatDate, formatGHS } from '@/lib/formatters';
import { GHANA_REGIONS } from '@/lib/formatters';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { useConfirm } from '@/components/shared/confirm-dialog';
import {TransferCorrectionPanel} from '@/components/pages/shared/transfer-correction-panel';
import {SavingsCorrectionPanel} from '@/components/pages/shared/savings-correction-panel';
import {WithdrawalReviewPanel} from '@/components/pages/shared/withdrawal-review-panel';
import {RefundReviewPanel} from '@/components/pages/shared/refund-review-panel';
import {PaymentReconciliationPanel} from '@/components/pages/shared/payment-reconciliation-panel';
import {AccountSessions} from '@/components/pages/shared/account-sessions';
import {
  User, Shield, Bell, Lock, Smartphone, Camera, Eye, EyeOff,
  Fingerprint, Globe, Settings, History, Key, AlertTriangle, Copy, RefreshCw,
  Building2, CreditCard, MessageSquare, CheckCircle2, XCircle, Zap,
  ExternalLink, Info, ChevronRight, Radio, QrCode, Wallet,
  Landmark, Mail, Phone, MapPin, FileText, Palette, Languages,
  Send, AlertOctagon, Megaphone, ShieldCheck, Gift
} from 'lucide-react';

// =============================================
// MAIN COMPONENT
// =============================================
export function AdminSettings() {
  const { user } = useAdminStore();

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Settings</h2>
        <p className="text-muted-foreground text-sm">
          Manage your admin profile, company configuration, integrations, and security
        </p>
      </div>

      <Tabs defaultValue="company" className="space-y-6">
        <TabsList className="flex w-full overflow-x-auto lg:w-auto lg:inline-grid lg:grid-cols-5 no-scrollbar">
          <TabsTrigger value="company" className="gap-1.5 min-w-fit text-xs sm:text-sm">
            <Building2 className="h-3.5 w-3.5 hidden sm:block" />
            Company
          </TabsTrigger>
          <TabsTrigger value="payments" className="gap-1.5 min-w-fit text-xs sm:text-sm">
            <CreditCard className="h-3.5 w-3.5 hidden sm:block" />
            Payments
          </TabsTrigger>
          <TabsTrigger value="sms" className="gap-1.5 min-w-fit text-xs sm:text-sm">
            <MessageSquare className="h-3.5 w-3.5 hidden sm:block" />
            SMS &amp; OTP
          </TabsTrigger>
          <TabsTrigger value="profile" className="gap-1.5 min-w-fit text-xs sm:text-sm">
            <User className="h-3.5 w-3.5 hidden sm:block" />
            Profile
          </TabsTrigger>
          <TabsTrigger value="security" className="gap-1.5 min-w-fit text-xs sm:text-sm">
            <Shield className="h-3.5 w-3.5 hidden sm:block" />
            Security
          </TabsTrigger>
        </TabsList>

        {/* ============ COMPANY DETAILS TAB ============ */}
        <TabsContent value="company" className="space-y-6">
          <CompanyDetailsTab />
        </TabsContent>

        {/* ============ PAYMENT GATEWAYS TAB ============ */}
        <TabsContent value="payments" className="space-y-6">
          <PaymentGatewaysTab />
        </TabsContent>

        {/* ============ SMS & OTP TAB ============ */}
        <TabsContent value="sms" className="space-y-6">
          <SMSProvidersTab />
        </TabsContent>

        {/* ============ PROFILE TAB ============ */}
        <TabsContent value="profile" className="space-y-6">
          <ProfileTab user={user} />
        </TabsContent>

        {/* ============ SECURITY TAB ============ */}
        <TabsContent value="security" className="space-y-6">
          <SecurityTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// =============================================
// COMPANY DETAILS TAB
// =============================================
function CompanyDetailsTab() {
  const { company, updateCompanyDetails } = useConfigStore();
  const [editingCompany, setEditingCompany] = useState(false);

  // Local form state
  const [form, setForm] = useState({ ...company });

  const handleFieldChange = (field: string, value: string | number | boolean) => {
    setForm(prev => ({ ...prev, [field]: value }));
  };

  const handleSave = () => {
    updateCompanyDetails(form);
    setEditingCompany(false);
    toast.info('Local company draft updated', {
      description: 'Saved to this browser only; not verified or committed to the institution registry.',
    });
  };

  const handleCancel = () => {
    setForm({ ...company });
    setEditingCompany(false);
  };

  return (
    <div className="space-y-6">
      {/* Company Information */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Building2 className="h-5 w-5" />
                Company Information
              </CardTitle>
              <CardDescription>
                Local browser company draft — not registered or verified institution details
              </CardDescription>
            </div>
            {!editingCompany ? (
              <Button variant="outline" size="sm" onClick={() => setEditingCompany(true)}>
                Edit Details
              </Button>
            ) : (
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={handleCancel}>Cancel</Button>
                <Button size="sm" onClick={handleSave}>Save Changes</Button>
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Company Name & Trading Name */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="companyName">Registered Company Name</Label>
              {editingCompany ? (
                <Input
                  id="companyName"
                  value={form.companyName}
                  onChange={(e) => handleFieldChange('companyName', e.target.value)}
                  placeholder="e.g. iSusuPro Microfinance Ltd."
                  className="h-12"
                />
              ) : (
                <p className="h-12 flex items-center px-3 rounded-md border bg-muted/50 text-sm">
                  {form.companyName || 'Not configured'}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="tradingName">Trading Name / Brand</Label>
              {editingCompany ? (
                <Input
                  id="tradingName"
                  value={form.tradingName}
                  onChange={(e) => handleFieldChange('tradingName', e.target.value)}
                  placeholder="e.g. iSusuPro"
                  className="h-12"
                />
              ) : (
                <p className="h-12 flex items-center px-3 rounded-md border bg-muted/50 text-sm">
                  {form.tradingName || 'Not configured'}
                </p>
              )}
            </div>
          </div>

          {/* Registration & Tax */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="regNumber">Company Registration Number</Label>
              {editingCompany ? (
                <Input
                  id="regNumber"
                  value={form.registrationNumber}
                  onChange={(e) => handleFieldChange('registrationNumber', e.target.value)}
                  placeholder="e.g. CS-XXXXXX"
                  className="h-12"
                />
              ) : (
                <p className="h-12 flex items-center px-3 rounded-md border bg-muted/50 text-sm font-mono">
                  {form.registrationNumber || 'Not configured'}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="tin">Tax Identification Number (TIN)</Label>
              {editingCompany ? (
                <Input
                  id="tin"
                  value={form.taxIdentificationNumber}
                  onChange={(e) => handleFieldChange('taxIdentificationNumber', e.target.value)}
                  placeholder="e.g. C0000000000"
                  className="h-12 font-mono"
                />
              ) : (
                <p className="h-12 flex items-center px-3 rounded-md border bg-muted/50 text-sm font-mono">
                  {form.taxIdentificationNumber || 'Not configured'}
                </p>
              )}
            </div>
          </div>

          {/* Company Type & Industry */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Company Type</Label>
              {editingCompany ? (
                <div className="grid gap-2">
                  {([
                    { value: 'sole_proprietorship', label: 'Sole Proprietorship' },
                    { value: 'partnership', label: 'Partnership' },
                    { value: 'limited_liability', label: 'Limited Liability Company' },
                    { value: 'cooperative', label: 'Cooperative Society' },
                    { value: 'ngo', label: 'NGO / Non-Profit' },
                  ] as const).map((ct) => (
                    <div
                      key={ct.value}
                      className={`flex items-center gap-3 rounded-lg border p-3 cursor-pointer transition-colors text-sm ${
                        form.companyType === ct.value
                          ? 'border-primary bg-primary/5'
                          : 'border-muted hover:border-muted-foreground/30'
                      }`}
                      onClick={() => handleFieldChange('companyType', ct.value)}
                    >
                      <div className={`h-4 w-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        form.companyType === ct.value ? 'border-primary' : 'border-muted-foreground/30'
                      }`}>
                        {form.companyType === ct.value && <div className="h-2 w-2 rounded-full bg-primary" />}
                      </div>
                      <span className="font-medium">{ct.label}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="h-12 flex items-center px-3 rounded-md border bg-muted/50 text-sm capitalize">
                  {form.companyType.replace('_', ' ')}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="industry">Industry</Label>
              {editingCompany ? (
                <Input
                  id="industry"
                  value={form.industry}
                  onChange={(e) => handleFieldChange('industry', e.target.value)}
                  placeholder="e.g. Microfinance"
                  className="h-12"
                />
              ) : (
                <p className="h-12 flex items-center px-3 rounded-md border bg-muted/50 text-sm">
                  {form.industry}
                </p>
              )}
            </div>
          </div>

          {/* Description */}
          <div className="space-y-2">
            <Label htmlFor="description">Company Description</Label>
            {editingCompany ? (
              <Textarea
                id="description"
                value={form.description}
                onChange={(e) => handleFieldChange('description', e.target.value)}
                placeholder="Brief description of your company..."
                rows={3}
                className="resize-none"
              />
            ) : (
              <p className="min-h-[60px] flex items-start px-3 py-2.5 rounded-md border bg-muted/50 text-sm">
                {form.description || 'No description provided'}
              </p>
            )}
          </div>

          <Separator />

          {/* Contact Information */}
          <div>
            <h4 className="text-sm font-semibold mb-3 flex items-center gap-2">
              <Phone className="h-4 w-4 text-muted-foreground" />
              Contact Information
            </h4>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="compEmail">Business Email</Label>
                {editingCompany ? (
                  <Input
                    id="compEmail"
                    type="email"
                    value={form.email}
                    onChange={(e) => handleFieldChange('email', e.target.value)}
                    placeholder="info@company.com"
                    className="h-12"
                  />
                ) : (
                  <p className="h-12 flex items-center px-3 rounded-md border bg-muted/50 text-sm">
                    {form.email || 'Not configured'}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="compPhone">Business Phone</Label>
                {editingCompany ? (
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-muted-foreground whitespace-nowrap">+233</span>
                    <Input
                      id="compPhone"
                      value={form.phone.replace('+233', '').replace(/^0/, '')}
                      onChange={(e) => handleFieldChange('phone', e.target.value)}
                      placeholder="XX XXX XXXX"
                      className="flex-1 h-12"
                    />
                  </div>
                ) : (
                  <p className="h-12 flex items-center px-3 rounded-md border bg-muted/50 text-sm">
                    {form.phone ? formatPhoneGH(form.phone) : 'Not configured'}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="website">Website</Label>
                {editingCompany ? (
                  <Input
                    id="website"
                    value={form.website}
                    onChange={(e) => handleFieldChange('website', e.target.value)}
                    placeholder="https://www.company.com"
                    className="h-12"
                  />
                ) : (
                  <p className="h-12 flex items-center px-3 rounded-md border bg-muted/50 text-sm">
                    {form.website || 'Not configured'}
                  </p>
                )}
              </div>
            </div>
          </div>

          <Separator />

          {/* Address */}
          <div>
            <h4 className="text-sm font-semibold mb-3 flex items-center gap-2">
              <MapPin className="h-4 w-4 text-muted-foreground" />
              Physical Address
            </h4>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="address">Street Address</Label>
                {editingCompany ? (
                  <Input
                    id="address"
                    value={form.address}
                    onChange={(e) => handleFieldChange('address', e.target.value)}
                    placeholder="e.g. 31 Makola Road"
                    className="h-12"
                  />
                ) : (
                  <p className="h-12 flex items-center px-3 rounded-md border bg-muted/50 text-sm">
                    {form.address || 'Not configured'}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="city">City</Label>
                {editingCompany ? (
                  <Input
                    id="city"
                    value={form.city}
                    onChange={(e) => handleFieldChange('city', e.target.value)}
                    placeholder="e.g. Accra"
                    className="h-12"
                  />
                ) : (
                  <p className="h-12 flex items-center px-3 rounded-md border bg-muted/50 text-sm">
                    {form.city || 'Not configured'}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="region">Region</Label>
                {editingCompany ? (
                  <div className="relative">
                    <select
                      id="region"
                      value={form.region}
                      onChange={(e) => handleFieldChange('region', e.target.value)}
                      className="h-12 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {GHANA_REGIONS.map(r => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <p className="h-12 flex items-center px-3 rounded-md border bg-muted/50 text-sm">
                    {form.region}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="digitalAddress">Ghana Post Digital Address</Label>
                {editingCompany ? (
                  <Input
                    id="digitalAddress"
                    value={form.digitalAddress}
                    onChange={(e) => handleFieldChange('digitalAddress', e.target.value)}
                    placeholder="e.g. GA-123-4567"
                    className="h-12 font-mono"
                  />
                ) : (
                  <p className="h-12 flex items-center px-3 rounded-md border bg-muted/50 text-sm font-mono">
                    {form.digitalAddress || 'Not configured'}
                  </p>
                )}
              </div>
            </div>
          </div>

          <Separator />

          {/* Platform Settings */}
          <div>
            <h4 className="text-sm font-semibold mb-3 flex items-center gap-2">
              <Settings className="h-4 w-4 text-muted-foreground" />
              Platform Settings
            </h4>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Currency</Label>
                <p className="h-12 flex items-center px-3 rounded-md border bg-muted/50 text-sm font-semibold">
                  {form.currency === 'GHS' ? 'Ghana Cedi (GHS - ₵)' : 'US Dollar (USD - $)'}
                </p>
              </div>
              <div className="space-y-2">
                <Label>Date Format</Label>
                {editingCompany ? (
                  <div className="relative">
                    <select
                      value={form.dateFormat}
                      onChange={(e) => handleFieldChange('dateFormat', e.target.value)}
                      className="h-12 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option value="DD/MM/YYYY">DD/MM/YYYY (18/04/2026)</option>
                      <option value="MM/DD/YYYY">MM/DD/YYYY (04/18/2026)</option>
                      <option value="YYYY-MM-DD">YYYY-MM-DD (2026-04-18)</option>
                    </select>
                  </div>
                ) : (
                  <p className="h-12 flex items-center px-3 rounded-md border bg-muted/50 text-sm">
                    {form.dateFormat}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label>Timezone</Label>
                <p className="h-12 flex items-center px-3 rounded-md border bg-muted/50 text-sm">
                  {form.timezone} (GMT)
                </p>
              </div>
              <div className="space-y-2">
                <Label>Default Language</Label>
                {editingCompany ? (
                  <div className="relative">
                    <select
                      value={form.defaultLanguage}
                      onChange={(e) => handleFieldChange('defaultLanguage', e.target.value)}
                      className="h-12 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option value="en">English</option>
                      <option value="tw">Twi</option>
                      <option value="fa">Fante</option>
                      <option value="ga">Ga</option>
                    </select>
                  </div>
                ) : (
                  <p className="h-12 flex items-center px-3 rounded-md border bg-muted/50 text-sm">
                    {{ en: 'English', tw: 'Twi', fa: 'Fante', ga: 'Ga' }[form.defaultLanguage]}
                  </p>
                )}
              </div>
            </div>
          </div>

          <Separator />

          {/* Transaction Limits */}
          <div>
            <h4 className="text-sm font-semibold mb-3 flex items-center gap-2">
              <Landmark className="h-4 w-4 text-muted-foreground" />
              Transaction Limits
            </h4>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="dailyLimit">Max Daily Transaction Limit</Label>
                {editingCompany ? (
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">₵</span>
                    <Input
                      id="dailyLimit"
                      type="number"
                      value={form.maxDailyTransactionLimit}
                      onChange={(e) => handleFieldChange('maxDailyTransactionLimit', Number(e.target.value))}
                      className="h-12 pl-8 font-mono"
                    />
                  </div>
                ) : (
                  <p className="h-12 flex items-center px-3 rounded-md border bg-muted/50 text-sm font-mono font-semibold">
                    {formatGHS(form.maxDailyTransactionLimit)}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="singleLimit">Max Single Transaction Limit</Label>
                {editingCompany ? (
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">₵</span>
                    <Input
                      id="singleLimit"
                      type="number"
                      value={form.maxSingleTransactionLimit}
                      onChange={(e) => handleFieldChange('maxSingleTransactionLimit', Number(e.target.value))}
                      className="h-12 pl-8 font-mono"
                    />
                  </div>
                ) : (
                  <p className="h-12 flex items-center px-3 rounded-md border bg-muted/50 text-sm font-mono font-semibold">
                    {formatGHS(form.maxSingleTransactionLimit)}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="minSusu">Min Susu Contribution</Label>
                {editingCompany ? (
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">₵</span>
                    <Input
                      id="minSusu"
                      type="number"
                      value={form.minSusuContribution}
                      onChange={(e) => handleFieldChange('minSusuContribution', Number(e.target.value))}
                      className="h-12 pl-8 font-mono"
                    />
                  </div>
                ) : (
                  <p className="h-12 flex items-center px-3 rounded-md border bg-muted/50 text-sm font-mono font-semibold">
                    {formatGHS(form.minSusuContribution)}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="maxSusu">Max Susu Contribution</Label>
                {editingCompany ? (
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">₵</span>
                    <Input
                      id="maxSusu"
                      type="number"
                      value={form.maxSusuContribution}
                      onChange={(e) => handleFieldChange('maxSusuContribution', Number(e.target.value))}
                      className="h-12 pl-8 font-mono"
                    />
                  </div>
                ) : (
                  <p className="h-12 flex items-center px-3 rounded-md border bg-muted/50 text-sm font-mono font-semibold">
                    {formatGHS(form.maxSusuContribution)}
                  </p>
                )}
              </div>
            </div>
          </div>

          <Separator />

          {/* Registration Toggles */}
          <div className="space-y-4">
            <h4 className="text-sm font-semibold flex items-center gap-2">
              <User className="h-4 w-4 text-muted-foreground" />
              Registration Settings
            </h4>
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-sm font-medium">Customer Self-Registration</Label>
                <p className="text-xs text-muted-foreground">Allow new customers to sign up on the platform</p>
              </div>
              <Switch
                checked={form.enableCustomerRegistration}
                onCheckedChange={(checked) => handleFieldChange('enableCustomerRegistration', checked)}
                disabled={!editingCompany}
              />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-sm font-medium">Agent Self-Registration</Label>
                <p className="text-xs text-muted-foreground">Allow new agents to apply directly</p>
              </div>
              <Switch
                checked={form.enableAgentRegistration}
                onCheckedChange={(checked) => handleFieldChange('enableAgentRegistration', checked)}
                disabled={!editingCompany}
              />
            </div>
          </div>

          {/* Save button for mobile */}
          {editingCompany && (
            <div className="flex gap-3 pt-2 lg:hidden">
              <Button variant="outline" className="flex-1" onClick={handleCancel}>Cancel</Button>
              <Button className="flex-1" onClick={handleSave}>Save Changes</Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Branding */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Palette className="h-5 w-5" />
            Branding &amp; Appearance
          </CardTitle>
          <CardDescription>Customize the platform look and feel for your company</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Primary Brand Color</Label>
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg border-2" style={{ backgroundColor: form.primaryColor }} />
                <Input
                  value={form.primaryColor}
                  onChange={(e) => handleFieldChange('primaryColor', e.target.value)}
                  placeholder="#2563EB"
                  className="h-10 font-mono"
                  disabled={!editingCompany}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Secondary Brand Color</Label>
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg border-2" style={{ backgroundColor: form.secondaryColor }} />
                <Input
                  value={form.secondaryColor}
                  onChange={(e) => handleFieldChange('secondaryColor', e.target.value)}
                  placeholder="#F59E0B"
                  className="h-10 font-mono"
                  disabled={!editingCompany}
                />
              </div>
            </div>
          </div>
          {!editingCompany && (
            <p className="text-xs text-muted-foreground">
              Click &quot;Edit Details&quot; above to modify branding colors.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// =============================================
// PAYMENT GATEWAYS TAB
// =============================================
type HubtelGroup={fields:{slot:string;provisioned:boolean}[];provisioned:boolean;verification:'not_verified';activation:'disabled'};
type HubtelStatus={provider:'hubtel';collection:HubtelGroup;disbursement:HubtelGroup;sms:HubtelGroup;authorization:'not_authorized';credentialEntry:'locked'};
function HubtelServerReadiness({groups}:{groups:('collection'|'disbursement'|'sms')[]}){
 const [status,setStatus]=useState<HubtelStatus|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function load(){setStatus(null);setError('');setBusy(true);try{const r=await apiFetch<HubtelStatus>('/api/v1/integrations/hubtel/readiness');if(r.provider!=='hubtel'||r.authorization!=='not_authorized'||r.credentialEntry!=='locked'||groups.some(g=>r[g]?.verification!=='not_verified'||r[g]?.activation!=='disabled'||!Array.isArray(r[g]?.fields)||r[g].fields.length!==3||r[g].fields.some(f=>typeof f.provisioned!=='boolean')||r[g].provisioned!==r[g].fields.every(f=>f.provisioned)))throw new Error('Unexpected readiness response');setStatus(r);}catch{setError('Server provisioning status could not be confirmed. No integration is activated.');}finally{setBusy(false);}}
 return <Card><CardHeader><CardTitle className="text-base">Server provisioning status</CardTitle><CardDescription>Check protected credential-slot presence without retrieving credentials or calling Hubtel.</CardDescription></CardHeader><CardContent className="space-y-3"><Button size="sm" variant="outline" disabled={busy} onClick={()=>void load()}>{busy?'Checking…':'Refresh provisioning status'}</Button>{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{status&&groups.map(g=><div key={g} className="rounded border p-3 text-sm space-y-1"><p className="font-medium capitalize">{g} · {status[g].fields.filter(f=>f.provisioned).length}/3 credential slots provisioned</p><p className="text-muted-foreground">Provider not verified · Activation disabled</p></div>)}<p className="text-xs text-muted-foreground">Provisioning does not confirm valid credentials, merchant permissions, payment settlement or SMS delivery.</p></CardContent></Card>;
}

// Preview the exact provider credential schema without accepting secrets in this release.
function HubtelCredentialFields({fields}:{fields:{label:string;description:string}[]}) {
  return <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label="Required Hubtel configuration fields">{fields.map(field=><div key={field.label} className="min-w-0 space-y-1"><dt className="text-sm font-medium">{field.label}</dt><dd className="rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground" aria-label={field.label+' — entry locked'}>Server configuration required</dd><dd className="text-xs text-muted-foreground">{field.description}</dd></div>)}</dl>;
}

function PaymentGatewaysTab() {
  return <div className="space-y-4">
    <HubtelServerReadiness groups={['collection','disbursement']}/>
    <PaymentReconciliationPanel key={useAdminStore.getState().user.id}/><RefundReviewPanel key={'refund-'+useAdminStore.getState().user.id} role="admin"/><WithdrawalReviewPanel key={'withdrawal-'+useAdminStore.getState().user.id} role="admin"/><SavingsCorrectionPanel key={'savings-correction-'+useAdminStore.getState().user.id} role="admin"/><TransferCorrectionPanel key={'transfer-correction-'+useAdminStore.getState().user.id} role="admin"/>
    <Card className="border-amber-300"><CardHeader><CardTitle className="text-base">Payment integration readiness</CardTitle><CardDescription>Provider configuration and live financial operations are disabled in this synthetic preview.</CardDescription></CardHeader><CardContent className="space-y-2 text-sm"><Badge variant="outline">Not authorized for live payments</Badge><p>Do not enter real API keys in the preview or browser storage. Credentials must be provisioned through a protected server-side configuration after the integration contract and authorization controls are verified.</p><p>Possession of keys is not evidence of settlement, permission or successful connectivity.</p></CardContent></Card>
    <Card><CardHeader><CardTitle className="text-base">Hubtel — primary provider</CardTitle><CardDescription>Required merchant capabilities and integration evidence.</CardDescription></CardHeader><CardContent className="space-y-3 text-sm">{[
      ['Receive money / hosted checkout','Collection account and approved payment channels; documented checkout and collection contracts.'],
      ['Send money','Separate disbursement account, permitted channels and approved transfer limits.'],
      ['Status verification','Provider-side transaction query and exact reference, currency, amount and fee evidence.'],
      ['Refunds','Collection-account entitlement, original provider order reference and documented refund status.'],
      ['Notifications','Documented callback authentication or verification procedure, approved callback URL and any allowlisting.'],
      ['Credentials','Sales API ID and API Key for each permitted service or account; server-side provisioning only.'],
    ].map(([title,description])=><div key={title} className="border rounded-lg p-3 space-y-1"><p className="font-medium">{title}</p><p className="text-muted-foreground">{description}</p></div>)}<p className="text-xs text-muted-foreground">No connection test, provider activation or fee claim has been recorded.</p></CardContent></Card>
    <Card><CardHeader><CardTitle className="text-base">Hubtel Payment API — collection</CardTitle><CardDescription>Sales API authentication uses API ID as username and API Key as password. Credential entry is locked in this preview.</CardDescription></CardHeader><CardContent><HubtelCredentialFields fields={[
      {label:'Payment API ID',description:'Hubtel Sales API identifier (called clientId in the existing implementations).'},
      {label:'Payment API Key',description:'Hubtel Sales API secret (called clientSecret in the existing implementations).'},
      {label:'Merchant ID / Collection Account Number',description:'Merchant account number used for hosted checkout and direct collections.'},
    ]}/></CardContent></Card>
    <Card><CardHeader><CardTitle className="text-base">Hubtel Payment API — disbursement</CardTitle><CardDescription>Separate service entitlement and credentials; do not assume that collection access permits payouts.</CardDescription></CardHeader><CardContent><HubtelCredentialFields fields={[
      {label:'Disbursement API ID',description:'API identifier authorized for Send Money.'},
      {label:'Disbursement API Key',description:'API secret authorized for Send Money.'},
      {label:'Disbursement Account Number',description:'Hubtel account from which outgoing payments are funded.'},
    ]}/><p className="mt-3 text-xs text-muted-foreground">Payment references, checkout IDs and transaction IDs identify individual payments, not reusable API credentials.</p></CardContent></Card>
    <Card><CardHeader><CardTitle className="text-base">Paystack — optional secondary provider</CardTitle><CardDescription>Not enabled. Independent provider contract, settlement checks and credentials are required before authorization.</CardDescription></CardHeader></Card>
  </div>;
}

// =============================================
// SMS & OTP PROVIDERS TAB
// =============================================
function SMSProvidersTab() {
  return <div className="space-y-4"><HubtelServerReadiness groups={['sms']}/><Card className="border-amber-300"><CardHeader><CardTitle className="text-base">SMS and OTP integration readiness</CardTitle><CardDescription>No provider has been verified or authorized in this preview.</CardDescription></CardHeader><CardContent className="space-y-3 text-sm"><Badge variant="outline">Not connected</Badge><p>Credential entry is locked until protected server-side storage is available. No messages are sent from this interface.</p></CardContent></Card>
    <Card><CardHeader><CardTitle className="text-base">Hubtel SMS API</CardTitle><CardDescription>Independent SMS credentials. POST requests use HTTP Basic authentication with Client ID and Client Secret.</CardDescription></CardHeader><CardContent className="space-y-3"><HubtelCredentialFields fields={[
      {label:'SMS Sender ID',description:'Approved sender name displayed to recipients; maximum 11 characters.'},
      {label:'SMS Client ID (API ID)',description:'Hubtel SMS authentication username, not the payment API ID.'},
      {label:'SMS Client Secret (API Secret / Key)',description:'Hubtel SMS authentication password. Required in addition to the Client ID.'},
    ]}/><p className="text-xs text-muted-foreground">A successful submission is not proof of SMS delivery. Delivery status must be checked separately. OTP uses the configured SMS service and requires independent expiry, retry and abuse controls.</p></CardContent></Card>
    <Card><CardHeader><CardTitle className="text-base">Arkesel — optional SMS provider</CardTitle><CardDescription>Separate provider-specific configuration and verification required. Hubtel credential fields must not be reused for Arkesel.</CardDescription></CardHeader></Card>
  </div>;
}

// =============================================
// PROFILE TAB
// =============================================
function ProfileTab({ user }: { user: { id: string; name: string; email: string; phone: string; memberSince: string } }) {
  return <RecordedAdminProfile key={user.id} owner={user.id}/>;
}
function RecordedAdminProfile({owner}:{owner:string}){
 const [profile,setProfile]=useState<{id:string;name:string;email:string;phone:string;role:string;branch?:string;memberSince:string}|null>(null);
 type Terms={loanAlerts:'on'|'off';agentAlerts:'on'|'off';systemUpdates:'on'|'off'};
 type Preferences=Terms&{revision:number;updatedAt:string};
 type Report={scope:string;delivery:string;securityAlerts:string;owner:string;record:Preferences|null};
 const [record,setRecord]=useState<Report|null>(null),[terms,setTerms]=useState<Terms>({loanAlerts:'off',agentAlerts:'off',systemUpdates:'off'}),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const tokenRef=useRef<string|null>(null),seq=useRef(0),lock=useRef(false);
 useEffect(()=>{const clear=()=>{if(tokenRef.current!==getApiToken()){++seq.current;tokenRef.current=null;setProfile(null);setRecord(null);setNotice('');setBusy(false);}};window.addEventListener('storage',clear);return()=>{++seq.current;window.removeEventListener('storage',clear);};},[]);
 async function load(save=false){
  if(lock.current)return;const token=getApiToken();if(!token||save&&token!==tokenRef.current){setNotice('Sign in again or reload recorded settings.');return;}lock.current=true;const request=++seq.current;setBusy(true);setNotice('');
  const previous=record?.record?.revision??0;let confirmedRevision:number|undefined;
  try{const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
   if(save){const r=await apiFetch<{revision:number;recorded:boolean;changed:boolean}>('/api/v1/auth/admin-preferences',{method:'POST',headers,body:JSON.stringify({revision:previous,...terms})});if(!r.recorded||typeof r.changed!=='boolean'||r.revision!==(r.changed?previous+1:previous))throw Error();confirmedRevision=r.revision;}
   const [p,r]=await Promise.all([apiFetch<NonNullable<typeof profile>>('/api/v1/auth/me',{headers}),apiFetch<Report>('/api/v1/auth/admin-preferences',{headers})]);
   if(request!==seq.current||getApiToken()!==token)return;
   if(!p||p.id!==owner||p.role!=='admin'||![p.name,p.email,p.phone,p.memberSince].every(v=>typeof v==='string')||p.branch!==undefined&&typeof p.branch!=='string'||r.scope!=='personal_informational_preferences'||r.owner!==owner||r.delivery!=='not_verified'||r.securityAlerts!=='not_configurable')throw Error();
   if(r.record!==null&&(!Number.isSafeInteger(r.record.revision)||r.record.revision<1||!Number.isFinite(Date.parse(r.record.updatedAt))||![r.record.loanAlerts,r.record.agentAlerts,r.record.systemUpdates].every(v=>v==='on'||v==='off')))throw Error();
   if(save&&(!r.record||r.record.revision!==confirmedRevision||r.record.loanAlerts!==terms.loanAlerts||r.record.agentAlerts!==terms.agentAlerts||r.record.systemUpdates!==terms.systemUpdates))throw Error();
   tokenRef.current=token;setProfile(p);setRecord(r);if(r.record)setTerms({loanAlerts:r.record.loanAlerts,agentAlerts:r.record.agentAlerts,systemUpdates:r.record.systemUpdates});else setTerms({loanAlerts:'off',agentAlerts:'off',systemUpdates:'off'});
   if(save)setNotice('Personal preferences recorded by the server. Delivery is not verified.');
  }catch{if(request===seq.current){tokenRef.current=null;setProfile(null);setRecord(null);setNotice(save?'Save not confirmed. Reload before retrying.':'Recorded account information unavailable.');}}
  finally{lock.current=false;if(request===seq.current)setBusy(false);}
 }
 const visible=tokenRef.current===getApiToken()?profile:null;
 return <div className="space-y-4"><Card><CardHeader><CardTitle>Administrator profile</CardTitle><CardDescription>Current server-recorded identity. Identity, role and branch changes require separate authorized workflows.</CardDescription></CardHeader><CardContent className="space-y-3"><Button variant="outline" onClick={()=>void load()} disabled={busy}>{busy?'Checking…':'Load recorded profile and preferences'}</Button>{notice&&<p role="status" className="text-sm text-muted-foreground">{notice}</p>}{visible&&<div className="grid gap-3 sm:grid-cols-2">{[['Name',visible.name],['Email',visible.email],['Phone',visible.phone],['Role','System administrator'],['Branch',visible.branch||'Not recorded'],['Member since',visible.memberSince]].map(([label,value])=><div key={label} className="rounded-md border p-3 break-words"><p className="text-xs text-muted-foreground">{label}</p><p className="font-medium">{value||'Not recorded'}</p></div>)}</div>}</CardContent></Card>
 <Card><CardHeader><CardTitle>Personal notification preferences</CardTitle><CardDescription>Record your preferences for informational updates. Email, SMS and push delivery are not verified. Security alerts cannot be disabled here.</CardDescription></CardHeader><CardContent className="space-y-4">{visible&&record?<><p className="text-xs text-muted-foreground">{record.record?'Recorded revision '+record.record.revision:'No preference has been recorded. Choose your preferences below.'}</p>{([['loanAlerts','Loan updates'],['agentAlerts','Agent performance updates'],['systemUpdates','Informational system updates']] as const).map(([k,label])=><div className="flex items-center justify-between gap-3" key={k}><Label>{label}</Label><Switch aria-label={label} checked={terms[k]==='on'} disabled={busy} onCheckedChange={v=>setTerms(t=>({...t,[k]:v?'on':'off'}))}/></div>)}<Button disabled={busy} onClick={()=>void load(true)}>Record preferences</Button></>:<p className="text-sm text-muted-foreground">Load the recorded profile first.</p>}</CardContent></Card>
 <Card><CardHeader><CardTitle>System configuration</CardTitle><CardDescription>Maintenance access policy is managed by the authorized deployment operator. No browser-only maintenance switch or simulated session termination.</CardDescription></CardHeader></Card></div>;
}

// =============================================
// SECURITY TAB
// =============================================
function SecurityTab(){const {user}=useAdminStore();return <div className="space-y-4"><AccountSessions key={user.id}/><Card><CardHeader><CardTitle>Administrator account protection</CardTitle><CardDescription>PIN rotation, multi-factor enrollment, biometric authentication and administrator API credential management require verified server-side workflows. These actions are not currently available; no sample credentials or security toggles are presented.</CardDescription></CardHeader></Card></div>;}
