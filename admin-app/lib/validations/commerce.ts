import { z } from "zod";
import { checkoutFaceStatus } from "../checkout-face-status.ts";
import { philippineMobileSchema } from "./philippine-mobile.ts";

const addressField = z.string().trim().max(200).nullable();
export const customerOrderIdSchema = z.string().uuid();

export const checkoutSchema = z
  .object({
    submissionId: z.string().uuid(),
    customerName: z
      .string()
      .trim()
      .min(2, "Enter a full name with at least 2 characters.")
      .max(100, "Enter a full name with no more than 100 characters."),
    contactNumber: philippineMobileSchema,
    fulfillment: z.enum(["pickup", "delivery"]),
    branchId: z.string().uuid().nullable(),
    deliveryQuoteId: z.string().uuid().nullable(),
    addressLine1: addressField,
    // Missing codes are supported for older checkout clients.
    provinceCode: z
      .string()
      .regex(/^[0-9]{1,20}$/)
      .optional(),
    cityCode: z
      .string()
      .regex(/^[0-9]{1,20}$/)
      .optional(),
    barangayCode: z
      .string()
      .regex(/^[0-9]{1,20}$/)
      .optional(),
    barangay: addressField,
    city: addressField,
    province: addressField,
    postalCode: z.string().trim().max(20).nullable(),
    paymentMethod: z.enum(["cash", "online", "home_credit", "store_card"]),
    paymentTiming: z.enum(["reservation", "full"]).nullable().default(null),
    paymentProvider: z.enum(["gcash", "bank_transfer", "card"]).nullable(),
    paymentRecipientId: z.string().uuid().nullable(),
    termsVersion: z.string().min(1).max(100),
    returnPolicyVersion: z.string().min(1).max(100),
    privacyVersion: z.string().min(1).max(100),
    termsAccepted: z.literal(true),
    privacyAccepted: z.literal(true),
    couponCode: z.string().trim().max(32).nullable().default(null),
    items: z
      .array(
        z.object({
          variantId: z.string().uuid(),
          branchId: z.string().uuid(),
          quantity: z.number().int().min(1).max(99),
        }),
      )
      .min(1)
      .max(30),
    documents: z
      .array(
        z.discriminatedUnion("kind", [
          z.object({
            kind: z.enum(["payment_proof", "identity"]),
            objectPath: z.string().min(1).max(160),
          }),
          z.object({
            kind: z.literal("selfie"),
            objectPath: z.string().min(1).max(160),
            faceMatchScore: z.number().int().min(0).max(100).nullable(),
            faceMatchStatus: z.enum(["face_verified", "manual_review"]),
          }),
        ]),
      )
      .max(6),
  })
  .superRefine((value, context) => {
    for (const field of [
      "addressLine1",
      "province",
      "city",
      "barangay",
    ] as const) {
      if (!value[field]?.trim()) {
        context.addIssue({
          code: "custom",
          path: [field],
          message: "This address field is required.",
        });
      }
    }
    const selfies = value.documents.filter((document) => document.kind === "selfie");
    if (
      selfies.length > 1 ||
      selfies.some((document) => document.faceMatchStatus !== checkoutFaceStatus(document.faceMatchScore)) ||
      (selfies.length > 0 && !value.documents.some((document) => document.kind === "identity"))
    ) {
      context.addIssue({ code: "custom", path: ["documents"], message: "Capture a selfie with your valid ID." });
    }
    if (value.documents.some((document) => document.kind === "payment_proof")) {
      context.addIssue({
        code: "custom",
        path: ["documents"],
        message: "Payment proof must be submitted after placing the order.",
      });
    }
    if (value.fulfillment === 'delivery' && !value.deliveryQuoteId) {
      context.addIssue({ code: 'custom', path: ['deliveryQuoteId'], message: 'Confirm your delivery quote first.' });
    }
    const branchIds = new Set(value.items.map((item) => item.branchId));
    if (branchIds.size !== 1 || (value.fulfillment === 'pickup' && !branchIds.has(value.branchId ?? ''))) {
      context.addIssue({ code: 'custom', path: ['items'], message: 'Choose cart items and pickup from the same branch.' });
    }
    const hasPaymentProvider = Boolean(value.paymentProvider);
    const hasPaymentRecipient = Boolean(value.paymentRecipientId);
    if (value.paymentMethod === "online" || value.paymentMethod === "store_card") {
      if (!value.paymentProvider) {
        context.addIssue({
          code: "custom",
          path: ["paymentProvider"],
          message: "Choose an online payment provider.",
        });
      }
      if (!value.paymentRecipientId) {
        context.addIssue({
          code: "custom",
          path: ["paymentRecipientId"],
          message: "Choose a payment recipient.",
        });
      }
    } else if (hasPaymentProvider || hasPaymentRecipient) {
      context.addIssue({
        code: "custom",
        path: ["paymentRecipientId"],
        message: "A recipient is only valid for online or pickup card payments.",
      });
    }
    if (value.paymentMethod === "online" ? !value.paymentTiming || value.paymentProvider === "card" : value.paymentTiming !== null) {
      context.addIssue({ code: "custom", path: ["paymentTiming"], message: "Choose a valid online payment option." });
    }
    if (value.fulfillment === "delivery" && value.paymentMethod === "online" && value.paymentTiming === "reservation") {
      context.addIssue({ code: "custom", path: ["paymentTiming"], message: "Online payment for delivery orders must be paid in full." });
    }
    if ((value.paymentMethod === "home_credit" || value.paymentMethod === "store_card") && value.fulfillment !== "pickup") {
      context.addIssue({ code: "custom", path: ["paymentMethod"], message: "This payment method requires store pickup." });
    }
    if (value.paymentMethod === "store_card" && value.paymentProvider !== "card") {
      context.addIssue({ code: "custom", path: ["paymentRecipientId"], message: "Choose an active card payment account." });
    }
  });

export type CheckoutInput = z.input<typeof checkoutSchema>;

export const paymentProofSubmissionSchema = z
  .object({
    orderId: customerOrderIdSchema,
    objectPath: z.string().trim().min(1).max(160),
    paymentReference: z.string().trim().max(120).nullable(),
  })
  .strict();

export const customerOrderPaymentDetailsSchema = z
  .object({
    order_id: customerOrderIdSchema,
    order_number: z.string().min(1),
    payment_method: z.enum(["online", "home_credit"]),
    status: z.enum([
      "awaiting_payment",
      "awaiting_confirmation",
      "confirmed",
      "cancelled",
      "expired",
      "completed",
    ]),
    total_minor: z.number().int().nonnegative(),
    payment_due_minor: z.number().int().nonnegative(),
    payment_expires_at: z.string().datetime({ offset: true }).nullable(),
    payment_provider: z.enum(["gcash", "bank_transfer", "card"]),
    payment_reference: z.string().nullable(),
    payment_method_name: z.string().min(1),
    recipient_name: z.string().min(1),
    account_details: z.string(),
    instructions: z.string().nullable(),
    payment_qr_path: z.string().min(1).nullable(),
    has_payment_proof: z.boolean(),
  })
  .strict();

export type CustomerOrderPaymentDetails = z.infer<
  typeof customerOrderPaymentDetailsSchema
>;
