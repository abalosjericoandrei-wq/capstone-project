import { z } from 'zod';

const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';

export const settingsAssetPathSchema = z.string().regex(
  new RegExp(
    `^(logos/${uuid}\\.(jpg|png|webp)|hero/${uuid}\\.(jpg|png|webp)|about/${uuid}\\.(jpg|png|webp)|recipients/(gcash|bank_transfer|card)/qr/${uuid}\\.(jpg|png|webp))$`
  )
);

export const businessSettingsSchema = z.object({
  businessName: z.string().trim().min(1).max(120).refine(
    (value) => !/[\u0000-\u001f\u007f]/.test(value)
  ),
  phone: z.string().trim().max(40).refine(
    (value) => value === '' || /^\+?[0-9][0-9() .-]{2,38}$/.test(value)
  ),
  email: z.string().trim().max(254).email().or(z.literal('')),
  address: z.string().trim().max(300).refine(
    (value) => !/[\u0000-\u001f\u007f]/.test(value)
  ),
  businessHours: z.string().trim().max(200).refine(
    (value) => !/[\u0000-\u001f\u007f]/.test(value)
  ),
  logoPath: z.string().regex(new RegExp(`^logos/${uuid}\\.(jpg|png|webp)$`)).nullable(),
  heroImagePath: z.string().regex(new RegExp(`^hero/${uuid}\\.(jpg|png|webp)$`)).nullable().optional(),
  aboutImagePath: z.string().regex(new RegExp(`^about/${uuid}\\.(jpg|png|webp)$`)).nullable(),
}).strict();

export const phoneVerificationSettingsSchema = z.object({
  phoneVerificationRequired: z.boolean(),
}).strict();

export const paymentRecipientSettingsSchema = z.object({
  id: z.string().uuid().nullable(),
  provider: z.enum(['gcash', 'bank_transfer', 'card']),
  paymentMethodName: z.string().trim().min(1).max(120).refine(
    (value) => !/[\u0000-\u001f\u007f]/.test(value)
  ),
  recipientName: z.string().trim().min(1).max(120).refine(
    (value) => !/[\u0000-\u001f\u007f]/.test(value)
  ),
  accountNumber: z.string().trim().min(1).max(500).refine(
    (value) => !/[\u0000-\u001f\u007f]/.test(value)
  ),
  instructions: z.string().trim().max(500).refine(
    (value) => !/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/.test(value)
  ).nullable(),
  paymentQrPath: z.string().nullable(),
  active: z.boolean(),
}).strict().superRefine((value, context) => {
  if (value.paymentQrPath !== null && !new RegExp(`^recipients/${value.provider}/qr/${uuid}\\.(jpg|png|webp)$`).test(value.paymentQrPath)) {
    context.addIssue({
      code: 'custom',
      path: ['paymentQrPath'],
      message: 'Upload a valid payment QR image.',
    });
  }
});
