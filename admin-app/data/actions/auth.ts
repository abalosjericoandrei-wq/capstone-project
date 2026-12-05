"use server";

import { authenticatorVerificationPath, getPasswordResetStatus } from '@/data/auth/mfa';
import { mapPasswordRateLimit, passwordRateLimitError } from '@/data/auth/password-auth-errors';
import { beginPasswordLogin, finishPasswordLogin, reservePasswordReset } from '@/data/auth/password-auth-rate-limit';
import { revalidatePath } from "next/cache";
import { createClient, discardSignIn } from "@/data/supabase/server";
import { queueWelcomeEmail } from "@/data/email/welcome-email";
import { getSiteUrl } from "@/lib/site-url";
import { portalSignInDestination, portalSignInError } from "@/lib/permissions";
import type { LoginPortal } from "@/lib/customer-routes";
import {
  loginSchema,
  registerSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from "@/lib/validations/auth";

export type ActionResult<T = undefined> =
  | { success: true; data: T }
  | {
      success: false;
      error: string;
      fieldErrors?: Record<string, string[]>;
      verificationRequired?: boolean;
      rateLimited?: boolean;
    };

export async function loginAction(formData: FormData) {
  return signIn(formData, 'customer');
}

export async function staffLoginAction(formData: FormData) {
  return signIn(formData, 'staff');
}

async function signIn(
  formData: FormData,
  portal: LoginPortal,
): Promise<ActionResult<{ redirectTo: string; requiresVerification?: boolean }>> {
  const supabase = await createClient();

  const validation = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!validation.success) {
    return {
      success: false,
      error: "Please fix the highlighted fields.",
      fieldErrors: validation.error.flatten().fieldErrors,
    };
  }

  let signedIn = false;
  try {
    const attempt = await beginPasswordLogin(validation.data.email);
    if (!attempt) return {
      success: false,
      error: 'Too many failed login attempts. Please try again in 15 minutes.',
      rateLimited: true,
    };
    let outcome: 'success' | 'failed' | 'ignored' = 'ignored';
    const { data, error } = await (async () => {
      try {
        const result = await supabase.auth.signInWithPassword(validation.data);
        if (!result.error) {
          signedIn = true;
          outcome = 'success';
        }
        else if (result.error.code === 'invalid_credentials') outcome = 'failed';
        return result;
      } finally {
        await finishPasswordLogin(attempt, outcome);
      }
    })();

    if (error) {
      const limit = mapPasswordRateLimit(error, "login");
      if (limit) return limit;
      if (error.code === "email_not_confirmed") {
        return {
          success: false,
          error: "Verify your email before signing in.",
          verificationRequired: true,
        };
      }
      return { success: false, error: "Invalid email or password." };
    }

    const { data: profile } = await supabase
      .from("user_profiles")
      .select("scope, is_full_access, permissions")
      .eq("id", data.user.id)
      .single();

    const redirectTo = portalSignInDestination(portal, profile, formData.get("redirectTo"));
    if (!redirectTo) {
      await discardSignIn(supabase);
      return { success: false, error: portalSignInError(portal, profile?.scope) };
    }

    const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel(data.session.access_token);
    if (assurance.error) {
      await discardSignIn(supabase);
      return { success: false, error: "Could not check your sign-in security. Please try again." };
    }
    if (assurance.data.nextLevel === 'aal2' && assurance.data.currentLevel !== 'aal2') {
      return { success: true, data: {
        redirectTo: authenticatorVerificationPath(redirectTo),
        requiresVerification: true,
      } };
    }

    return { success: true, data: { redirectTo } };
  } catch {
    if (signedIn) await discardSignIn(supabase);
    return { success: false, error: "Something went wrong. Please try again." };
  }
}

export async function registerAction(
  formData: FormData,
): Promise<ActionResult<{ otpSent: boolean }>> {
  const supabase = await createClient();

  const validation = registerSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
    fullName: formData.get("fullName") || undefined,
  });

  if (!validation.success) {
    return {
      success: false,
      error: "Please fix the highlighted fields.",
      fieldErrors: validation.error.flatten().fieldErrors,
    };
  }

  const { email, password, fullName } = validation.data;

  try {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${getSiteUrl()}/auth/confirm`,
        data: { full_name: fullName ?? null },
      },
    });

    const limit = error && mapPasswordRateLimit(error, "signup");
    if (limit) return limit;

    if (
      error?.code === "email_exists" ||
      error?.code === "user_already_exists" ||
      data.user?.identities?.length === 0
    ) {
      return {
        success: false,
        error: "An account with this email already exists. Sign in or reset your password.",
      };
    }

    if (error) return { success: false, error: "Unable to create your account. Please try again." };

    if (data.session && data.user) queueWelcomeEmail(data.user);
    return { success: true, data: { otpSent: !data.session } };
  } catch {
    return { success: false, error: "Something went wrong. Please try again." };
  }
}

export async function forgotPasswordAction(
  formData: FormData,
): Promise<ActionResult> {
  const supabase = await createClient();

  const validation = forgotPasswordSchema.safeParse({
    email: formData.get("email"),
  });

  if (!validation.success) {
    return {
      success: false,
      error: "Please enter a valid email address.",
      fieldErrors: validation.error.flatten().fieldErrors,
    };
  }

  try {
    if (!await reservePasswordReset(validation.data.email)) return passwordRateLimitError("reset");
    const { error } = await supabase.auth.resetPasswordForEmail(
      validation.data.email,
      {
        redirectTo: `${getSiteUrl()}/auth/confirm`,
      },
    );

    if (error) {
      return mapPasswordRateLimit(error, "reset") ?? { success: false, error: "Could not send a password reset link. Please try again." };
    }

    return { success: true, data: undefined };
  } catch {
    return { success: false, error: "Something went wrong. Please try again." };
  }
}

export async function resetPasswordAction(
  formData: FormData,
): Promise<ActionResult> {
  const supabase = await createClient();

  const validation = resetPasswordSchema.safeParse({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!validation.success) {
    return {
      success: false,
      error: "Please fix the highlighted fields.",
      fieldErrors: validation.error.flatten().fieldErrors,
    };
  }

  try {
    const status = await getPasswordResetStatus(supabase.auth);
    if (status === 'challenge') {
      return { success: false, error: 'Verify your authenticator code before changing your password. Refresh this page to continue.' };
    }
    if (status !== 'ready') {
      return { success: false, error: 'Could not verify your recovery session. Open your password reset link and try again.' };
    }

    const { error } = await supabase.auth.updateUser({
      password: validation.data.password,
    });

    if (error) {
      return { success: false, error: error.message };
    }

    revalidatePath("/", "layout");
    return { success: true, data: undefined };
  } catch {
    return { success: false, error: "Something went wrong. Please try again." };
  }
}
