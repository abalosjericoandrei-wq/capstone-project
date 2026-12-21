'use client';

import {BusinessInfoEditor} from './BusinessInfoEditor';
import {PaymentRecipientEditor} from './PaymentRecipientEditor';
import {LegalPoliciesSettings} from './LegalPoliciesSettings';
import {CheckoutPhoneVerificationSettings} from './CheckoutPhoneVerificationSettings';
import type {AdminSystemSettings} from '@/data/commerce/system-settings';

export type FormSettingsCategory = 'business'|'checkout'|'payments'|'policies';

export function SystemSettingsManager({settings,category}:{settings:AdminSystemSettings;category:FormSettingsCategory}) {
  if(category==='business') return <BusinessInfoEditor businessInfo={settings.businessInfo} />;
  if(category==='checkout') return <CheckoutPhoneVerificationSettings required={settings.checkoutSettings.phoneVerificationRequired} />;
  if(category==='payments') return <PaymentRecipientEditor recipients={settings.paymentRecipients} />;
  return <LegalPoliciesSettings policies={settings.legalPolicies} />;
}
