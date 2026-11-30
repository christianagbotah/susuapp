'use client';

import { useState, useEffect } from 'react';
import {apiFetch} from '@/lib/api-client';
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
    toast.success('Company details saved', {
      description: 'Your company information has been updated successfully.',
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
                Your registered business details shown across the platform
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
function ProfileTab({ user }: { user: { name: string; email: string; phone: string; memberSince: string } }) {
  const [fullName, setFullName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [phone, setPhone] = useState(user.phone);
  const [branch, setBranch] = useState('Head Office');

  // System preferences
  const [notifications, setNotifications] = useState({
    securityAlerts: true,
    loanAlerts: true,
    agentAlerts: true,
    systemAlerts: true,
    email: true,
    sms: true,
    push: true,
  });

  const [maintenanceMode, setMaintenanceMode] = useState(false);

  const handleSaveProfile = () => {
    toast.success('Profile updated!', {
      description: 'Your admin profile changes have been saved successfully.',
    });
  };

  const handleNotificationToggle = (key: keyof typeof notifications) => {
    setNotifications((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSaveSystemSettings = () => {
    toast.success('System settings saved!', {
      description: 'Your system preferences have been updated.',
    });
  };

  return (
    <div className="space-y-6">
      {/* Profile Card */}
      <Card className="h-full">
        <CardHeader>
          <CardTitle>Admin Profile</CardTitle>
          <CardDescription>Your administrator account information</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Avatar */}
          <div className="flex items-center gap-4">
            <div className="relative">
              <Avatar className="h-16 w-16 sm:h-20 sm:w-20">
                <AvatarFallback className="bg-primary text-primary-foreground text-xl">
                  {getInitials(user.name)}
                </AvatarFallback>
              </Avatar>
              <Button
                size="icon"
                variant="outline"
                className="absolute -bottom-1 -right-1 h-7 w-7 rounded-full"
                onClick={() => toast.info('Upload feature', { description: 'Profile photo upload is not available in demo mode.' })}
              >
                <Camera className="h-3.5 w-3.5" />
              </Button>
            </div>
            <div>
              <p className="font-medium text-lg">{user.name}</p>
              <p className="text-sm text-muted-foreground">{formatPhoneGH(user.phone)}</p>
              <p className="text-xs text-muted-foreground mt-1">Admin since {formatDate(user.memberSince)}</p>
            </div>
          </div>

          <Separator />

          {/* Form Fields */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="fullName">Full Name</Label>
              <Input id="fullName" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Enter your full name" className="h-12" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email Address</Label>
              <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Enter your email" className="h-12" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">Phone Number</Label>
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground whitespace-nowrap">+233</span>
                <Input id="phone" value={phone.replace('+233', '').replace(/^0/, '')} onChange={(e) => setPhone(e.target.value)} placeholder="24 XXX XXXX" className="flex-1 h-12" />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="role">Role</Label>
              <div className="flex items-center gap-2">
                <Input id="role" value="System Administrator" disabled className="h-12 bg-muted" />
                <Badge variant="secondary" className="shrink-0">Read-only</Badge>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="branch">Branch</Label>
              <Input id="branch" value={branch} onChange={(e) => setBranch(e.target.value)} placeholder="Assigned branch" className="h-12" />
            </div>
          </div>

          <div className="flex justify-end">
            <Button onClick={handleSaveProfile}>Save Changes</Button>
          </div>
        </CardContent>
      </Card>

      {/* Notification Preferences */}
      <Card className="h-full">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5" />
            Notification Preferences
          </CardTitle>
          <CardDescription>Choose which system alerts you receive</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {[
            { key: 'securityAlerts' as const, label: 'Security Alerts', description: 'Suspicious login attempts and security events' },
            { key: 'loanAlerts' as const, label: 'Loan Alerts', description: 'New loan applications and overdue payments' },
            { key: 'agentAlerts' as const, label: 'Agent Performance Alerts', description: 'Agent compliance and performance reports' },
            { key: 'systemAlerts' as const, label: 'System Alerts', description: 'Platform errors, downtime, and updates' },
            { key: 'email' as const, label: 'Email Notifications', description: 'Receive critical alerts via email' },
            { key: 'sms' as const, label: 'SMS Notifications', description: 'Receive urgent alerts via text message' },
            { key: 'push' as const, label: 'Push Notifications', description: 'Receive push notifications on your device' },
          ].map((item) => (
            <div key={item.key} className="flex items-center justify-between">
              <div>
                <Label className="text-sm font-medium">{item.label}</Label>
                <p className="text-xs text-muted-foreground">{item.description}</p>
              </div>
              <Switch checked={notifications[item.key]} onCheckedChange={() => handleNotificationToggle(item.key)} />
            </div>
          ))}
          <div className="flex justify-end pt-2">
            <Button onClick={handleSaveSystemSettings}>Save Preferences</Button>
          </div>
        </CardContent>
      </Card>

      {/* Maintenance Mode */}
      <Card className="h-full">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Settings className="h-5 w-5" />
            System Configuration
          </CardTitle>
          <CardDescription>Configure default platform settings and behavior</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-500 mt-0.5 shrink-0" />
              <div className="space-y-0.5">
                <Label className="text-sm font-medium">Maintenance Mode</Label>
                <p className="text-xs text-muted-foreground">
                  Enable to temporarily disable customer access for system updates. All active sessions will be terminated.
                </p>
              </div>
            </div>
            <Switch
              checked={maintenanceMode}
              onCheckedChange={(checked) => {
                setMaintenanceMode(checked);
                toast.success(
                  checked ? 'Maintenance mode enabled' : 'Maintenance mode disabled',
                  { description: checked ? 'Customer portal is now inaccessible.' : 'Customer portal is now accessible.' }
                );
              }}
              className="scale-110 shrink-0"
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// =============================================
// SECURITY TAB
// =============================================
function SecurityTab() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [biometricEnabled, setBiometricEnabled] = useState(true);

  const [apiKey] = useState('isp_admin_sk_7f3a9b2c4d5e6f1a8b9c0d1e2f3a4b5c');
  const [apiKeyVisible, setApiKeyVisible] = useState(false);

  const [sessions] = useState([
    { id: '1', device: 'Chrome on Windows (Desktop)', location: 'Accra, Ghana', lastActive: 'Active now', current: true },
    { id: '2', device: 'Safari on MacBook Pro', location: 'Accra, Ghana', lastActive: '1 hour ago', current: false },
    { id: '3', device: 'Firefox on Linux', location: 'Kumasi, Ghana', lastActive: '5 hours ago', current: false },
  ]);
  const [revokedSessions, setRevokedSessions] = useState<Set<string>>(new Set());

  const handleChangePassword = () => {
    if (!currentPassword || !newPassword || !confirmPassword) {
      toast.error('Missing fields', { description: 'Please fill in all password fields.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Passwords do not match', { description: 'New password and confirmation must be the same.' });
      return;
    }
    if (newPassword.length < 8) {
      toast.error('Weak password', { description: 'Password must be at least 8 characters long.' });
      return;
    }
    toast.success('Password changed', { description: 'Your admin password has been updated successfully.' });
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
  };

  const handleRevokeSession = (id: string, device: string) => {
    setRevokedSessions((prev) => new Set(prev).add(id));
    toast.success('Session revoked', { description: `${device} has been logged out.` });
  };

  const handleCopyApiKey = () => {
    navigator.clipboard.writeText(apiKey).then(
      () => toast.success('API key copied', { description: 'API key has been copied to clipboard.' }),
      () => toast.info('API key copied', { description: apiKey })
    );
  };

  const handleRegenerateApiKey = () => {
    toast.success('API key regenerated', { description: 'A new API key has been generated. The old key is now invalid.' });
  };

  return (
    <div className="space-y-6">
      {/* Change Password */}
      <Card className="h-full">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Key className="h-5 w-5" />Change Password</CardTitle>
          <CardDescription>Update your admin password regularly to maintain security</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {[
            { id: 'currentPassword', label: 'Current Password', value: currentPassword, setter: setCurrentPassword, show: showCurrentPassword, setShow: setShowCurrentPassword },
            { id: 'newPassword', label: 'New Password', value: newPassword, setter: setNewPassword, show: showNewPassword, setShow: setShowNewPassword },
            { id: 'confirmPassword', label: 'Confirm New Password', value: confirmPassword, setter: setConfirmPassword, show: showConfirmPassword, setShow: setShowConfirmPassword },
          ].map(field => (
            <div key={field.id} className="space-y-2">
              <Label htmlFor={field.id}>{field.label}</Label>
              <div className="relative">
                <Input
                  id={field.id}
                  type={field.show ? 'text' : 'password'}
                  value={field.value}
                  onChange={(e) => field.setter(e.target.value)}
                  placeholder={field.id === 'currentPassword' ? 'Enter current password' : field.id === 'newPassword' ? 'Enter new password (min 8 characters)' : 'Confirm new password'}
                  className="h-12"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute right-0 top-0 h-full px-3 hover:bg-transparent"
                  onClick={() => field.setShow(!field.show)}
                >
                  {field.show ? <EyeOff className="h-4 w-4 text-muted-foreground" /> : <Eye className="h-4 w-4 text-muted-foreground" />}
                </Button>
              </div>
            </div>
          ))}
          <div className="flex justify-end">
            <Button onClick={handleChangePassword}>Update Password</Button>
          </div>
        </CardContent>
      </Card>

      {/* 2FA */}
      <Card className="h-full">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Fingerprint className="h-5 w-5" />Two-Factor Authentication</CardTitle>
          <CardDescription>Add an extra layer of security to your admin account</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-muted-foreground" />
                <Label className="text-sm font-medium">Two-Factor Authentication (2FA)</Label>
              </div>
              <p className="text-xs text-muted-foreground pl-6">Require a verification code via authenticator app when signing in</p>
            </div>
            <Switch
              checked={twoFactorEnabled}
              onCheckedChange={(checked) => {
                setTwoFactorEnabled(checked);
                toast.success(checked ? '2FA enabled' : '2FA disabled', {
                  description: checked ? 'You will need an authenticator code when signing in.' : 'Two-factor authentication has been turned off.',
                });
              }}
              className="scale-110"
            />
          </div>
          <Separator />
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <Fingerprint className="h-4 w-4 text-muted-foreground" />
                <Label className="text-sm font-medium">Biometric Login</Label>
              </div>
              <p className="text-xs text-muted-foreground pl-6">Use fingerprint or face recognition to sign in quickly</p>
            </div>
            <Switch
              checked={biometricEnabled}
              onCheckedChange={(checked) => {
                setBiometricEnabled(checked);
                toast.success(checked ? 'Biometric login enabled' : 'Biometric login disabled', {
                  description: checked ? 'You can now use biometrics to sign in.' : 'Biometric sign-in has been turned off.',
                });
              }}
              className="scale-110"
            />
          </div>
        </CardContent>
      </Card>

      {/* API Key */}
      <Card className="h-full">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Key className="h-5 w-5" />API Key</CardTitle>
          <CardDescription>Your admin API key for system integrations and external services</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-2">
            <Input
              readOnly
              value={apiKeyVisible ? apiKey : '•••••••••••••••••••••••••••••••••••••••'}
              className="h-12 font-mono text-sm"
            />
            <Button variant="outline" size="icon" className="shrink-0 h-12 w-12" onClick={() => setApiKeyVisible(!apiKeyVisible)}>
              {apiKeyVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </Button>
            <Button variant="outline" size="icon" className="shrink-0 h-12 w-12" onClick={handleCopyApiKey}>
              <Copy className="h-4 w-4" />
            </Button>
          </div>
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">Keep your API key secret. Never share it in publicly accessible areas.</p>
            <Button variant="destructive" size="sm" className="gap-1.5 shrink-0" onClick={handleRegenerateApiKey}>
              <RefreshCw className="h-3.5 w-3.5" />Regenerate
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Active Sessions */}
      <Card className="h-full">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Globe className="h-5 w-5" />Active Sessions</CardTitle>
          <CardDescription>Devices currently logged into your admin account</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {sessions.filter((s) => !revokedSessions.has(s.id)).map((session) => (
            <div key={session.id} className="mobile-list-item flex items-center justify-between rounded-lg border p-4">
              <div className="flex items-center gap-3 min-w-0">
                <Smartphone className="h-5 w-5 text-muted-foreground shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="font-medium text-sm truncate">{session.device}</p>
                    {session.current && <Badge variant="secondary" className="text-[10px] shrink-0">Current</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground">{session.location} &bull; {session.lastActive}</p>
                </div>
              </div>
              {!session.current && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
                  onClick={() => handleRevokeSession(session.id, session.device)}
                >
                  Revoke
                </Button>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
