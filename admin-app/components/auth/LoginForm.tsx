"use client";

import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Loader2, Mail } from "lucide-react";
import { toast } from "sonner";
import { addSignInNotice } from "@/lib/auth-sign-in-notice";
import { loginSchema, type LoginInput } from "@/lib/validations/auth";
import { loginAction, staffLoginAction } from "@/data/actions/auth";
import { existingLoginDestination } from "@/data/auth/existing-login";
import { normalizeAuthDestination, type LoginPortal } from "@/lib/customer-routes";
import { portalSignInError } from "@/lib/permissions";
import { LoginHeading } from "@/components/auth/LoginHeading";
import { Input } from "@/components/ui/Input";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { AuthOptions } from "@/components/auth/AuthOptions";
import { rememberVerificationEmail } from "@/data/auth/verification-email";
import Link from "next/link";
import { useAuth } from "@/components/auth/AuthProvider";

export function LoginForm({ portal }: { portal: LoginPortal }) {
  const router = useRouter();
  const { isSigningOut } = useAuth();
  const sessionCheck = useRef<AbortController | null>(null);
  const searchParams = useSearchParams();
  const safeRedirect = normalizeAuthDestination(searchParams.get("redirect"));
  const queryError = searchParams.get("error");
  const verifiedStaffEmail = searchParams.get("notice") === "staff_email_verified";
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  useEffect(() => {
    if (isSigningOut || queryError) return;
    const controller = new AbortController();
    sessionCheck.current = controller;
    void existingLoginDestination(portal, safeRedirect, controller.signal).then((destination) => {
      if (destination && !controller.signal.aborted) window.location.replace(destination);
    }).catch(() => {
      // A signed-in check should never block the form.
    }).finally(() => controller.abort());
    return () => controller.abort();
  }, [isSigningOut, portal, queryError, safeRedirect]);

  const onSubmit = async (data: LoginInput) => {
    setServerError(null);

    const formData = new FormData();
    formData.set("email", data.email);
    formData.set("password", data.password);
    if (safeRedirect) formData.set("redirectTo", safeRedirect);

    const signIn = portal === 'staff' ? staffLoginAction : loginAction;
    const result = await signIn(formData).catch(() => null);
    if (!result) {
      setServerError("Could not connect. Please try again.");
      return;
    }

    if (result.success) {
      const destination = new URL(result.data.redirectTo, window.location.origin);
      if (!result.data.requiresVerification) addSignInNotice(destination);
      window.location.replace(destination.pathname + destination.search + destination.hash);
    } else if (result.verificationRequired) {
      rememberVerificationEmail(data.email);
      toast.info("Verify your email to finish signing in.");
      router.push("/verify-email");
    } else {
      setServerError(result.error);
      toast.error(result.error);
    }
  };

  const queryErrorMessages: Record<string, string> = {
    wrong_login_portal: portalSignInError(portal, 'staff'),
    auth_callback_failed: "We couldn't complete sign in. Please try again.",
    recovery_link_expired: "That reset link has expired. Request a new one.",
    oauth_password_signin_required:
      "This email uses password sign-in. Please sign in with your email and password.",
  };
  const initialError = queryError
    ? (queryErrorMessages[queryError] ?? "Sign in failed. Please try again.")
    : null;
  const errorMessage = serverError ?? initialError;

  return (
    <div className="w-full">
      <LoginHeading portal={portal} redirect={safeRedirect} />
      {verifiedStaffEmail && (
        <p role="status" className="mb-5 rounded-md border bg-accent p-3 text-sm text-accent-foreground">
          Email verified. Use the Admin &amp; Staff Portal to sign in.
        </p>
      )}

      <form
        onSubmit={(event) => {
          sessionCheck.current?.abort();
          void handleSubmit(onSubmit)(event);
        }}
        className="space-y-5"
        noValidate
      >
        <Input
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          leadingIcon={<Mail className="h-4 w-4" />}
          trailingIcon={
            errors.email ? (
              <AlertCircle className="h-4 w-4 text-destructive" />
            ) : undefined
          }
          error={errors.email?.message}
          disabled={isSubmitting}
          {...register("email")}
        />

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label htmlFor="password" className="text-sm font-medium">
              Password
            </label>
            <Link prefetch={false}
              href="/forgot-password"
              className="text-sm font-medium text-foreground hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <PasswordInput
            id="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            error={errors.password?.message}
            show={showPassword}
            onToggle={() => setShowPassword((value) => !value)}
            disabled={isSubmitting}
            {...register("password")}
          />
        </div>

        {errorMessage && (
          <div
            className="rounded-md bg-destructive/10 p-3 text-sm text-destructive"
            role="alert"
          >
            {errorMessage}
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="flex h-10 w-full items-center justify-center rounded-md bg-primary-action px-8 text-sm font-medium text-primary-foreground shadow transition-colors hover:bg-primary-action-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
        >
          {isSubmitting ? (
            <>
              <Loader2
                className="mr-2 h-4 w-4 animate-spin"
                aria-hidden="true"
              />
              Signing in...
            </>
          ) : (
            "Sign in"
          )}
        </button>
      </form>

      <div className="relative my-6">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-background px-2 text-muted-foreground">Or</span>
        </div>
      </div>

      <AuthOptions portal={portal} redirect={safeRedirect} disabled={isSubmitting} />

      {portal === 'customer' && <p className="mt-6 text-center text-sm text-muted-foreground">
        Don&apos;t have an account?{" "}
        <Link prefetch={false}
          href="/register"
          className="font-medium text-foreground hover:underline"
        >
          Sign up
        </Link>
      </p>}
    </div>
  );
}
