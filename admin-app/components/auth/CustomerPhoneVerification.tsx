"use client";

import { LegalAgreementNotice } from "@/components/auth/LegalAgreementNotice";
import { syncCustomerPhoneCache } from "@/data/auth/customer-profile-client";
import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Phone, ShieldCheck } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { OtpCodeInput } from "@/components/auth/OtpCodeInput";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { PhilippineMobileInput } from "@/components/ui/PhilippineMobileInput";
import { requestPhoneVerificationAction, verifyPhoneVerificationAction } from "@/data/actions/phone-verification";
import { formatSavedPhilippineMobileNumber, toPhilippineMobileE164 } from "@/lib/phone-number";
import { philippineMobileSchema } from "@/lib/validations/philippine-mobile";

export function CustomerPhoneVerification({
  fieldError,
  initialPhoneNumber,
  initialVerifiedPhoneNumber,
  verificationEnabled,
  name = "contactNumber",
  required = false,
  disabled = false,
  helperText,
  value,
  onPhoneChange,
  onVerificationChange,
}: {
  fieldError?: string;
  initialPhoneNumber: string | null;
  initialVerifiedPhoneNumber: string | null;
  verificationEnabled: boolean;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  helperText?: string;
  value?: string;
  onPhoneChange?: (phone: string) => void;
  onVerificationChange?: (verified: boolean) => void;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [phoneEdit, setPhoneNumber] = useState<string>();
  const [open, setOpen] = useState(false);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [code, setCode] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const phoneNumber = value ?? phoneEdit ?? formatSavedPhilippineMobileNumber(initialPhoneNumber);
  const verifiedPhoneNumber = formatSavedPhilippineMobileNumber(initialVerifiedPhoneNumber);
  const valid = philippineMobileSchema.safeParse(phoneNumber).success;
  const isVerified = valid && phoneNumber === verifiedPhoneNumber;

  useEffect(() => {
    onVerificationChange?.(!verificationEnabled || isVerified);
  }, [isVerified, onVerificationChange, verificationEnabled]);

  useEffect(() => {
    if (!resendAt) return;
    const timer = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) window.clearInterval(timer);
    }, 250);
    return () => window.clearInterval(timer);
  }, [resendAt]);

  function changePhoneNumber(next: string) {
    if (onPhoneChange) onPhoneChange(next);
    else setPhoneNumber(next);
    if (next !== phoneNumber) {
      setChallengeId(null);
      setCode([]);
      setError(null);
    }
    onVerificationChange?.(!verificationEnabled || (next.length > 0 && next === verifiedPhoneNumber));
  }

  function close() {
    if (busy) return;
    setOpen(false);
    setCode([]);
    setError(null);
  }

  async function requestCode() {
    if (busy || !valid || Date.now() < resendAt) return;
    setBusy(true);
    setError(null);
    try {
      const result = await requestPhoneVerificationAction({ phoneNumber });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setChallengeId(result.data.challengeId);
      setCode([]);
      setResendAt(Date.now() + 60_000);
      setRemaining(60);
    } catch {
      setError("A verification code could not be sent. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!user || busy || !challengeId || code.join("").length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      const result = await verifyPhoneVerificationAction({ challengeId, code: code.join("") });
      if (!result.success) {
        setError(result.error);
        return;
      }
      const verifiedNumber = result.data.phoneNumber;
      await syncCustomerPhoneCache(queryClient, user.id, toPhilippineMobileE164(verifiedNumber), new Date().toISOString());
      if (onPhoneChange) onPhoneChange(verifiedNumber);
      else setPhoneNumber(verifiedNumber);
      onVerificationChange?.(true);
      setChallengeId(null);
      setCode([]);
      setOpen(false);
    } catch {
      setError("Phone verification is temporarily unavailable. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const resendLabel = remaining > 0
    ? "Resend in " + Math.floor(remaining / 60) + ":" + String(remaining % 60).padStart(2, "0")
    : "Resend code";

  return (
    <>
      <PhilippineMobileInput
        name={name}
        label="Contact number"
        value={phoneNumber}
        onValueChange={changePhoneNumber}
        required={required}
        disabled={disabled}
        leadingIcon={valid && (verificationEnabled || isVerified) ? undefined : <Phone className="size-4" aria-hidden="true" />}
        helperText={helperText}
        error={fieldError}
        rightAdornment={isVerified ? (
          <span role="status" className="inline-flex items-center gap-1 rounded-full bg-teal-100 px-2 py-1 text-xs font-medium text-teal-900">
            <CheckCircle2 className="size-3.5" aria-hidden="true" /> Verified
          </span>
        ) : verificationEnabled && valid ? (
          <Button type="button" size="sm" variant="outline" className="pointer-events-auto" disabled={disabled} onClick={() => {
            setPhoneNumber(phoneNumber);
            setOpen(true);
          }}>
            Verify
          </Button>
        ) : undefined}
      />

      {open && verificationEnabled && createPortal(
        <Modal open title="Verify Your Number" onClose={close}
          footer={<LegalAgreementNotice />}
        >
          <div className="space-y-4">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
              <ShieldCheck className="size-6" aria-hidden="true" />
            </div>
            <p className="text-center text-sm text-muted-foreground">
              {challengeId ? "Enter the 6-digit code sent to " : "We'll send a 6-digit verification code to "}
              <strong className="text-foreground">{phoneNumber}</strong>.
            </p>
            {challengeId ? (
              <form className="space-y-3" onSubmit={verifyCode}>
                <OtpCodeInput value={code} onChange={setCode} disabled={busy} error={error ?? undefined} />
                <Button type="submit" className="w-full" loading={busy} disabled={code.join("").length !== 6}>Verify Code</Button>
                <p className="text-center text-sm text-muted-foreground">
                  Didn&apos;t get a code?{" "}
                  <Button type="button" size={null} variant="link" disabled={busy || remaining > 0} onClick={requestCode}>
                    {resendLabel}
                  </Button>
                </p>
              </form>
            ) : (
              <>
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                <Button type="button" className="w-full" loading={busy} disabled={remaining > 0} onClick={requestCode}>
                  {remaining > 0 ? resendLabel : "Send Code"}
                </Button>
              </>
            )}
            <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={close}>
              Cancel Verification
            </Button>
          </div>
        </Modal>,
        document.body,
      )}
    </>
  );
}
