import { unstable_rethrow } from 'next/navigation';
import { requireFullAccess } from '@/data/auth/guards';
import { getCurrentLegalPolicies } from '@/data/commerce/legal-policies';
import type { createClient } from '@/data/supabase/server';
import type { LegalPolicy } from '@/data/legal-policies';
import type { PaymentProvider } from '@/types/commerce-tables';

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

export type AdminPaymentRecipient = {
  id: string;
  provider: PaymentProvider;
  paymentMethodName: string;
  recipientName: string;
  accountNumber: string;
  instructions: string | null;
  paymentQrPath: string | null;
  paymentQrUrl: string | null;
  active: boolean;
};

export type AdminBusinessInfo = {
  businessName: string;
  phone: string;
  email: string;
  address: string;
  businessHours: string;
  logoPath: string | null;
  logoUrl: string | null;
  heroImagePath: string | null;
  heroImageUrl: string | null;
  aboutImagePath: string | null;
  aboutImageUrl: string | null;
};

export type StorefrontBusinessInfo = Omit<
  AdminBusinessInfo,
  'logoPath' | 'aboutImagePath' | 'heroImagePath'
>;

export type AdminSystemSettings = {
  businessInfo: AdminBusinessInfo;
  checkoutSettings: {
    phoneVerificationRequired: boolean;
  };
  legalPolicies: LegalPolicy[];
  paymentRecipients: AdminPaymentRecipient[];
};

async function getHeroImage(supabase: SupabaseClient) {
  const { data, error } = await supabase.from('business_settings').select('hero_image_path').eq('id', 1).maybeSingle();
  if (error && error.code !== '42703') throw error;
  const path = data?.hero_image_path ?? null;
  const url = path ? supabase.storage.from('njet-storefront-branding').getPublicUrl(path).data.publicUrl : null;
  return { path, url };
}

export async function getAdminSystemSettings(category: "business"|"checkout"|"payments"|"policies" = "business"): Promise<{
  data: AdminSystemSettings | null;
  error: string | null;
}> {
  try {
    const { supabase } = await requireFullAccess('/admin/settings');
    const [
      businessResult,
      heroImage,
      recipientResult,
      legalPolicies,
    ] = await Promise.all([
      supabase
        .from('business_settings')
        .select('business_name, phone, email, address, business_hours, logo_path, about_image_path, phone_verification_required')
        .eq('id', 1)
        .maybeSingle(),
      category==='business' ? getHeroImage(supabase) : Promise.resolve({path:null,url:null}),
      category==='payments' ? supabase
        .from('payment_recipients')
        .select('id, provider, payment_method_name, recipient_name, account_details, instructions, payment_qr_path, active')
        .order('provider')
        .order('created_at')
        .limit(100) : Promise.resolve({data:[],error:null}),
      category==='policies' ? getCurrentLegalPolicies(supabase) : Promise.resolve([]),
    ]);
    if (businessResult.error) throw businessResult.error;
    if (recipientResult.error) throw recipientResult.error;
    if (!businessResult.data) throw new Error('Business settings are not initialized.');
    const branding = supabase.storage.from('njet-storefront-branding');

    return {
      data: {
        businessInfo: {
          businessName: businessResult.data.business_name,
          phone: businessResult.data.phone,
          email: businessResult.data.email,
          address: businessResult.data.address,
          businessHours: businessResult.data.business_hours,
          logoPath: businessResult.data.logo_path,
          logoUrl: businessResult.data.logo_path
            ? branding.getPublicUrl(businessResult.data.logo_path).data.publicUrl
            : null,
          heroImagePath: heroImage.path,
          heroImageUrl: heroImage.url,
          aboutImagePath: businessResult.data.about_image_path,
          aboutImageUrl: businessResult.data.about_image_path
            ? branding.getPublicUrl(businessResult.data.about_image_path).data.publicUrl
            : null,
        },
        checkoutSettings: {
          phoneVerificationRequired:
            businessResult.data.phone_verification_required,
        },
        legalPolicies,
        paymentRecipients: recipientResult.data.map((recipient) => {
          const storage = supabase.storage.from('njet-payment-recipient-media');
          return {
            id: recipient.id,
            provider: recipient.provider,
            paymentMethodName: recipient.payment_method_name,
            recipientName: recipient.recipient_name,
            accountNumber: recipient.account_details,
            instructions: recipient.instructions,
            paymentQrPath: recipient.payment_qr_path,
            paymentQrUrl: recipient.payment_qr_path
              ? storage.getPublicUrl(recipient.payment_qr_path).data.publicUrl
              : null,
            active: recipient.active,
          };
        }),
      },
      error: null,
    };
  } catch (error) {
    unstable_rethrow(error);
    console.error('Could not load system settings.', error);
    return {
      data: null,
      error: 'System settings could not be loaded. Confirm the settings migration is applied and try again.',
    };
  }
}

export async function getStorefrontBusinessInfo(
  supabase: SupabaseClient
): Promise<{ data: StorefrontBusinessInfo | null; error: string | null }> {
  try {
    const [{ data, error }, heroImage] = await Promise.all([
      supabase.from('business_settings')
        .select('business_name, phone, email, address, business_hours, logo_path, about_image_path')
        .eq('id', 1).maybeSingle(),
      getHeroImage(supabase),
    ]);
    if (error) throw error;
    if (!data) {
      return {
        data: null,
        error: 'Business contact information is not configured.',
      };
    }

    return {
      data: {
        heroImageUrl: heroImage.url,
        businessName: data.business_name,
        phone: data.phone,
        email: data.email,
        address: data.address,
        businessHours: data.business_hours,
        logoUrl: data.logo_path
          ? supabase.storage
              .from('njet-storefront-branding')
              .getPublicUrl(data.logo_path).data.publicUrl
          : null,
        aboutImageUrl: data.about_image_path
          ? supabase.storage
              .from('njet-storefront-branding')
              .getPublicUrl(data.about_image_path).data.publicUrl
          : null,
      },
      error: null,
    };
  } catch (error) {
    unstable_rethrow(error);
    console.error('Could not load storefront business information.', error);
    return {
      data: null,
      error: 'Business contact information is temporarily unavailable.',
    };
  }
}
