'use client';

import { CustomerPhoneVerification } from '@/components/auth/CustomerPhoneVerification';
import { PhilippineAddressFields, type PhilippineAddressValues } from '@/components/admin/commerce/PhilippineAddressFields';

export function ProfileContactFields({
  phoneNumber,
  address,
  verifiedPhoneNumber,
  verificationEnabled,
  fieldErrors,
  saving,
  onPhoneChange,
  onAddressChange,
}: {
  phoneNumber: string;
  address: PhilippineAddressValues;
  verifiedPhoneNumber: string | null;
  verificationEnabled: boolean;
  fieldErrors?: Record<string, string[]>;
  saving: boolean;
  onPhoneChange: (phone: string) => void;
  onAddressChange: (address: PhilippineAddressValues) => void;
}) {
  return (
    <section className="space-y-4 border-t pt-5">
      <h3 className="text-lg font-semibold">Contact information</h3>
      <CustomerPhoneVerification
        name="phoneNumber"
        value={phoneNumber}
        initialPhoneNumber={null}
        initialVerifiedPhoneNumber={verifiedPhoneNumber}
        verificationEnabled={verificationEnabled}
        onPhoneChange={onPhoneChange}
        fieldError={fieldErrors?.phoneNumber?.[0]}
        disabled={saving}
        helperText="Saving a different number clears its verification."
      />
      <PhilippineAddressFields
        title="Saved address"
        values={address}
        fieldErrors={fieldErrors}
        onChange={onAddressChange}
        disabled={saving}
      />
    </section>
  );
}
