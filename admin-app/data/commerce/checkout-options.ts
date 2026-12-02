import { unstable_rethrow } from 'next/navigation';
import { resolveCheckoutAddress, savedAddressColumns } from '@/data/commerce/checkout-address';
import { createClient } from '@/data/supabase/server';
import { getCurrentLegalPolicies } from '@/data/commerce/legal-policies';
import type { LegalPolicy, LegalPolicySlug } from '@/data/legal-policies';
import type { PaymentProvider } from '@/types/commerce-tables';

export type LegalPolicyVersions = Record<LegalPolicySlug, string>;

export type CheckoutOptions = {
  branches: { id: string; name: string; address: string }[];
  zones: { id: string; name: string; fee_minor: number }[];
  phoneVerificationRequired: boolean;
  customerPhoneNumber: string | null;
  customerPhoneVerified: boolean;
  initialAddress: ReturnType<typeof resolveCheckoutAddress>;
  paymentRecipients: {
    id: string;
    provider: PaymentProvider;
    paymentMethodName: string;
    recipientName: string;
    accountNumber: string;
    instructions: string | null;
  }[];
  policyVersions: LegalPolicyVersions;
  legalPolicies: LegalPolicy[];
};

export async function getCheckoutOptions(userId: string): Promise<{
  data: CheckoutOptions | null;
  error: string | null;
}> {
  try {
    const supabase = await createClient();
    const [
      { data: branches, error: branchError },
      { data: zones, error: zoneError },
      { data: recipients, error: recipientError },
      legalPolicies,
      { data: businessSettings, error: businessSettingsError },
      { data: customer, error: customerError },
    ] =
      await Promise.all([
        supabase
          .from('branches')
          .select('id, name, address')
          .eq('active', true)
          .order('name')
          .limit(100),
        supabase
          .from('delivery_zones')
          .select('id, name, fee_minor')
          .eq('active', true)
          .order('name')
          .limit(100),
        supabase
          .from('payment_recipients')
          .select('id, provider, payment_method_name, recipient_name, account_details, instructions')
          .eq('active', true)
          .order('provider')
          .order('created_at')
          .limit(100),
        getCurrentLegalPolicies(supabase),
        supabase
          .from('business_settings')
          .select('phone_verification_required')
          .eq('id', 1)
          .maybeSingle(),
        supabase
          .from('users')
          .select(`phone_number, phone_verified_at, ${savedAddressColumns}`)
          .eq('id', userId)
          .maybeSingle(),
      ]);
    if (branchError) throw branchError;
    if (zoneError) throw zoneError;
    if (recipientError) throw recipientError;
    if (businessSettingsError) throw businessSettingsError;
    if (customerError) throw customerError;
    if (!businessSettings || !customer) {
      throw new Error('Checkout phone settings could not be loaded.');
    }
    const paymentRecipients = recipients.map((recipient) => ({
      id: recipient.id,
      provider: recipient.provider,
      paymentMethodName: recipient.payment_method_name,
      recipientName: recipient.recipient_name,
      accountNumber: recipient.account_details,
      instructions: recipient.instructions,
    }));
    return {
      data: {
        branches,
        zones,
        phoneVerificationRequired: businessSettings.phone_verification_required,
        customerPhoneNumber: customer.phone_number,
        initialAddress: resolveCheckoutAddress(customer),
        customerPhoneVerified: Boolean(
          customer.phone_number && customer.phone_verified_at
        ),
        paymentRecipients,
        legalPolicies,
        policyVersions: Object.fromEntries(legalPolicies.map(({ slug, version }) => [slug, version])) as LegalPolicyVersions,
      },
      error: null,
    };
  } catch (error) {
    unstable_rethrow(error);
    console.error('Could not load checkout options.', error);
    return {
      data: null,
      error: 'Pickup and delivery options could not be loaded. Please try again later.',
    };
  }
}
