'use client';

import { prepareAdminFormSave } from '@/components/admin/admin-edit-form-state';
import { useState, type FormEvent } from 'react';
import Image from 'next/image';
import defaultHero from '@/components/shop/njet-storefront-hero.jpg';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { saveBusinessSettingsAction } from '@/data/actions/business-settings';
import { useInvalidateAdminSystemSettingsQuery } from '@/data/commerce/admin-system-settings-client';
import { useInvalidateStorefrontBusinessInfoQuery } from '@/data/commerce/storefront-business-info-client';
import {
  cleanupSystemSettingsAsset,
  uploadSystemSettingsAsset,
} from '@/data/commerce/system-settings-client';
import type { AdminBusinessInfo } from '@/data/commerce/system-settings';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

export function BusinessInfoEditor({
  businessInfo,
}: {
  businessInfo: AdminBusinessInfo;
}) {
  const router = useRouter();
  const invalidateSettings = useInvalidateAdminSystemSettingsQuery();
  const invalidateStorefrontBusinessInfo = useInvalidateStorefrontBusinessInfoQuery();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const markSaved = prepareAdminFormSave(event.currentTarget);
    if (busy) return;
    setBusy(true);
    setError(null);
    const form = event.currentTarget;
    const formData = new FormData(form);
    const uploadedPaths: string[] = [];

    try {
      let logoPath = formData.get('removeLogo') === 'on'
        ? null
        : businessInfo.logoPath;
      let aboutImagePath = formData.get('removeAboutImage') === 'on'
        ? null
        : businessInfo.aboutImagePath;
      const file = formData.get('logo');
      if (file instanceof File && file.size > 0) {
        const upload = await uploadSystemSettingsAsset(file, 'business-logo');
        if (upload.error || !upload.path) {
          throw new Error(upload.error ?? 'Could not upload the business logo.');
        }
        uploadedPaths.push(upload.path);
        logoPath = upload.path;
      }
      const aboutImage = formData.get('aboutImage');
      if (aboutImage instanceof File && aboutImage.size > 0) {
        const upload = await uploadSystemSettingsAsset(aboutImage, 'about-image');
        if (upload.error || !upload.path) {
          throw new Error(upload.error ?? 'Could not upload the About Us photo.');
        }
        uploadedPaths.push(upload.path);
        aboutImagePath = upload.path;
      }

      let heroImagePath: string | null | undefined = formData.get('resetHeroImage') === 'on' ? null : undefined;
      const heroImage = formData.get('heroImage');
      if (heroImage instanceof File && heroImage.size > 0) {
        const upload = await uploadSystemSettingsAsset(heroImage, 'hero-image');
        if (upload.error || !upload.path) throw new Error(upload.error ?? 'Could not upload the hero photo.');
        uploadedPaths.push(upload.path);
        heroImagePath = upload.path;
      }

      const result = await saveBusinessSettingsAction({
        businessName: formData.get('businessName'),
        phone: formData.get('phone'),
        email: formData.get('email'),
        address: formData.get('address'),
        businessHours: formData.get('businessHours'),
        logoPath,
        aboutImagePath,
        heroImagePath,
      });
      if (!result.success) throw new Error(result.error);

      markSaved();
      uploadedPaths.length = 0;
      const logoInput = form.elements.namedItem('logo');
      if (logoInput instanceof HTMLInputElement) logoInput.value = '';
      const removeLogoInput = form.elements.namedItem('removeLogo');
      if (removeLogoInput instanceof HTMLInputElement) removeLogoInput.checked = false;
      const aboutImageInput = form.elements.namedItem('aboutImage');
      if (aboutImageInput instanceof HTMLInputElement) aboutImageInput.value = '';
      const removeAboutImageInput = form.elements.namedItem('removeAboutImage');
      if (removeAboutImageInput instanceof HTMLInputElement) {
        removeAboutImageInput.checked = false;
      }
      const heroImageInput = form.elements.namedItem('heroImage');
      if (heroImageInput instanceof HTMLInputElement) heroImageInput.value = '';
      const resetHeroImageInput = form.elements.namedItem('resetHeroImage');
      if (resetHeroImageInput instanceof HTMLInputElement) resetHeroImageInput.checked = false;
      await Promise.all([
        invalidateSettings(),
        invalidateStorefrontBusinessInfo(),
      ]);
      toast.success('Business information saved.');
      if (result.data.warning) toast.warning(result.data.warning);
      router.refresh();
    } catch (saveError) {
      console.error('Could not save business information.', saveError);
      const cleanupResults = await Promise.all(
        uploadedPaths.map(cleanupSystemSettingsAsset)
      );
      const message = saveError instanceof Error
        ? saveError.message
        : 'Could not save business information.';
      const finalMessage = cleanupResults.some((removed) => !removed)
        ? `${message} An unused uploaded image could not be removed.`
        : message;
      setError(finalMessage);
      toast.error(finalMessage);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="max-w-3xl space-y-5 rounded-xl border bg-card p-4 sm:p-6">
      <header>
        <h2 className="text-xl font-semibold">Business profile</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          These details appear in the storefront header and contact footer.
        </p>
      </header>
      <form data-admin-edit className="space-y-4" onSubmit={submit}>
        <Input
          name="businessName"
          label="Business name"
          defaultValue={businessInfo.businessName}
          maxLength={120}
          required
          disabled={busy}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            name="phone"
            label="Phone"
            type="tel"
            defaultValue={businessInfo.phone}
            maxLength={40}
            disabled={busy}
          />
          <Input
            name="email"
            label="Email"
            type="email"
            defaultValue={businessInfo.email}
            maxLength={254}
            disabled={busy}
          />
        </div>
        <Input
          name="address"
          label="Business address"
          defaultValue={businessInfo.address}
          maxLength={300}
          disabled={busy}
        />
        <Input
          name="businessHours"
          label="Business hours"
          defaultValue={businessInfo.businessHours}
          maxLength={200}
          disabled={busy}
          helperText="Display-only storefront text. Configure appointment hours under Appointments → Branch Schedule."
        />
        <div className="space-y-3">
          {businessInfo.logoUrl && (
            <Image
              src={businessInfo.logoUrl}
              alt={`${businessInfo.businessName} logo`}
              width={320}
              height={160}
              unoptimized
              className="h-24 w-auto max-w-full rounded-md border object-contain p-2"
            />
          )}
          <Input
            name="logo"
            label="Business logo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            helperText="Optional. JPG, PNG, or WebP, up to 5 MB."
          />
          {businessInfo.logoPath && (
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="removeLogo"
                className="size-4 accent-primary"
                disabled={busy}
              />
              Remove current logo
            </label>
          )}
        </div>
        <div className="space-y-3">
          {businessInfo.aboutImageUrl && (
            <Image
              src={businessInfo.aboutImageUrl}
              alt="About section photo"
              width={640}
              height={360}
              unoptimized
              className="h-40 w-full max-w-xl rounded-md border object-cover"
            />
          )}
          <Input
            name="aboutImage"
            label="Store or team photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            helperText="Optional. Shown in the storefront About section. JPG, PNG, or WebP, up to 5 MB."
          />
          {businessInfo.aboutImagePath && (
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="removeAboutImage"
                className="size-4 accent-primary"
                disabled={busy}
              />
              Remove current About Us photo
            </label>
          )}
        </div>
        <div className="space-y-3">
          <Image
            src={businessInfo.heroImageUrl ?? defaultHero}
            alt="Current storefront hero"
            width={640}
            height={360}
            unoptimized
            className="h-40 w-full max-w-xl rounded-md border object-cover object-right"
          />
          <Input
            name="heroImage"
            label="Storefront hero photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            helperText="Shown at the top of the storefront. Use a wide JPG, PNG, or WebP, up to 5 MB."
          />
          {businessInfo.heroImagePath && (
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" name="resetHeroImage" className="size-4 accent-primary" disabled={busy} />
              Restore default hero photo
            </label>
          )}
        </div>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <Button type="submit" loading={busy} disabled={busy}>
          Save business information
        </Button>
      </form>
    </section>
  );
}
