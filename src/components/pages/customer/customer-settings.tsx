'use client';

import { useState } from 'react';
import { useCustomerStore } from '@/store/app-store';
import { getInitials, formatPhoneGH, formatDate } from '@/lib/formatters';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import { Progress } from '@/components/ui/progress';
import { toast } from 'sonner';
import { User, Shield, Bell, Lock, Smartphone, Camera, Upload, CheckCircle, AlertCircle, Eye, EyeOff, Fingerprint, Key, Globe, Mail, MessageSquare, Trash2 } from 'lucide-react';
import { GhanaCardVerification } from './ghana-card-verification';
import {AccountSessions} from '@/components/pages/shared/account-sessions';

export function CustomerSettings() {
  const { user } = useCustomerStore();


  // Profile form
  const [fullName, setFullName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [phone, setPhone] = useState(user.phone);
  const [address, setAddress] = useState(user.location || '');

  // Notification toggles
  const [notifications, setNotifications] = useState({
    email: true,
    sms: true,
    push: true,
    transactionAlerts: true,
    loanReminders: true,
    susuReminders: true,
    marketing: false,
    securityAlerts: true,
  });

  const handleSaveProfile = () => {
    toast.info('Profile changes not saved', {description:'Server-backed profile updates are not yet available.'});
  };

  const handleNotificationToggle = (key: keyof typeof notifications) => {
    setNotifications((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleUploadClick = (label: string) => {
    toast.info('Upload feature', {
      description: `${label} upload is not available in demo mode.`,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Settings</h2>
        <p className="text-muted-foreground text-sm">
          Manage your account, security, and preferences
        </p>
      </div>

      <Tabs defaultValue="profile" className="space-y-6">
        <TabsList className="grid w-full grid-cols-4 lg:w-auto lg:inline-grid">
          <TabsTrigger value="profile" className="gap-2">
            <User className="h-4 w-4 hidden sm:block" />
            Profile
          </TabsTrigger>
          <TabsTrigger value="kyc" className="gap-2">
            <Shield className="h-4 w-4 hidden sm:block" />
            KYC
          </TabsTrigger>
          <TabsTrigger value="security" className="gap-2">
            <Lock className="h-4 w-4 hidden sm:block" />
            Security
          </TabsTrigger>
          <TabsTrigger value="notifications" className="gap-2">
            <Bell className="h-4 w-4 hidden sm:block" />
            Alerts
          </TabsTrigger>
        </TabsList>

        {/* ============ PROFILE TAB ============ */}
        <TabsContent value="profile" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Personal Information</CardTitle>
              <CardDescription>Update your personal details and profile information</CardDescription>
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
                    onClick={() => handleUploadClick('Profile photo')}
                  >
                    <Camera className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <div>
                  <p className="font-medium text-lg">{user.name}</p>
                  <p className="text-sm text-muted-foreground">{formatPhoneGH(user.phone)}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Member since {formatDate(user.memberSince)}
                  </p>
                </div>
              </div>

              <Separator />

              {/* Form Fields */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="fullName">Full Name</Label>
                  <Input
                    id="fullName"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full name"
                    className="h-12"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email Address</Label>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter your email"
                    className="h-12"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="phone">Phone Number</Label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-muted-foreground whitespace-nowrap">+233</span>
                    <Input
                      id="phone"
                      value={phone.replace('+233', '').replace(/^0/, '')}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="24 XXX XXXX"
                      className="flex-1 h-12"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="address">Address / Location</Label>
                  <Input
                    id="address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Enter your address or location"
                    className="h-12"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <Button onClick={handleSaveProfile}>Save Changes</Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ============ KYC TAB ============ */}
        <TabsContent value="kyc" className="space-y-6">
          <GhanaCardVerification />
        </TabsContent>

        {/* ============ SECURITY TAB ============ */}
        <TabsContent value="security" className="space-y-4">
          <AccountSessions key={user.id}/>
          <Card><CardHeader><CardTitle>Account protection</CardTitle><CardDescription>PIN changes, multi-factor enrollment, biometric authentication and account deactivation are not currently available in this portal. Contact authorized support for account-security assistance. No local settings change can enable these protections.</CardDescription></CardHeader></Card>
        </TabsContent>

        {/* ============ NOTIFICATIONS TAB ============ */}
        <TabsContent value="notifications" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bell className="h-5 w-5" />
                Notification Preferences
              </CardTitle>
              <CardDescription>
                Choose how and when you want to be notified
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Channel toggles */}
              <div>
                <h4 className="text-sm font-medium mb-3">Notification Channels</h4>
                <div className="space-y-4">
                  {[
                    {
                      key: 'email' as const,
                      label: 'Email Notifications',
                      description: 'Receive notifications via email',
                      icon: Mail,
                    },
                    {
                      key: 'sms' as const,
                      label: 'SMS Notifications',
                      description: 'Receive notifications via text message',
                      icon: MessageSquare,
                    },
                    {
                      key: 'push' as const,
                      label: 'Push Notifications',
                      description: 'Receive push notifications on your device',
                      icon: Bell,
                    },
                  ].map((item) => (
                    <div key={item.key} className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <item.icon className="h-4 w-4 text-muted-foreground" />
                        <div>
                          <Label className="text-sm font-medium">{item.label}</Label>
                          <p className="text-xs text-muted-foreground">{item.description}</p>
                        </div>
                      </div>
                      <Switch
                        checked={notifications[item.key]}
                        onCheckedChange={() => handleNotificationToggle(item.key)}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <Separator />

              {/* Alert toggles */}
              <div>
                <h4 className="text-sm font-medium mb-3">Alert Types</h4>
                <div className="space-y-4">
                  {[
                    {
                      key: 'transactionAlerts' as const,
                      label: 'Transaction Alerts',
                      description: 'Get notified for every transaction on your account',
                    },
                    {
                      key: 'loanReminders' as const,
                      label: 'Loan Payment Reminders',
                      description: 'Reminders before loan payment due dates',
                    },
                    {
                      key: 'susuReminders' as const,
                      label: 'Susu Contribution Reminders',
                      description: 'Reminders for upcoming susu contributions',
                    },
                    {
                      key: 'marketing' as const,
                      label: 'Marketing Emails',
                      description: 'Promotional offers, tips, and product updates',
                    },
                    {
                      key: 'securityAlerts' as const,
                      label: 'Security Alerts',
                      description: 'Alerts for suspicious activity and login attempts',
                    },
                  ].map((item) => (
                    <div key={item.key} className="flex items-center justify-between">
                      <div>
                        <Label className="text-sm font-medium">{item.label}</Label>
                        <p className="text-xs text-muted-foreground">{item.description}</p>
                      </div>
                      <Switch
                        checked={notifications[item.key]}
                        onCheckedChange={() => handleNotificationToggle(item.key)}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  onClick={() =>
                    toast.success('Preferences saved', {
                      description: 'Your notification preferences have been updated.',
                    })
                  }
                >
                  Save Preferences
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
