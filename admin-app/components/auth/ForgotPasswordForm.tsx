'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Loader2, Mail, MailCheck } from 'lucide-react';
import { toast } from 'sonner';
import {
  forgotPasswordSchema,
  type ForgotPasswordInput,
} from '@/lib/validations/auth';
import { getVerificationCooldown, startVerificationCooldown } from '@/data/auth/verification-email';
import { forgotPasswordAction } from '@/data/actions/auth';
import { Input } from '@/components/ui/Input';

export function ForgotPasswordForm() {
  const [sent, setSent] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [cooldown, setCooldown] = useState<{ email: string; expiresAt: number }>();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const email = useWatch({ control, name: 'email' }).trim().toLowerCase();
  useEffect(() => {
    const deadline = cooldown?.email === email ? cooldown.expiresAt : getVerificationCooldown(email, 'password-reset');
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) window.clearInterval(interval);
    };
    const interval = window.setInterval(tick, 250);
    const initial = window.setTimeout(tick, 0);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(initial);
    };
  }, [email, cooldown]);

  const onSubmit = async (data: ForgotPasswordInput) => {
    if (remaining > 0) return;
    setServerError(null);

    const formData = new FormData();
    formData.set('email', data.email);

    const result = await forgotPasswordAction(formData);

    if (result.success || result.rateLimited) {
      setCooldown({ email: data.email, expiresAt: startVerificationCooldown(data.email, "password-reset") });
      setRemaining(60);
    }

    if (result.success) {
      setSent(true);
      toast.success('Password reset email sent.');
    } else {
      setServerError(result.error);
      toast.error(result.error);
    }
  };

  if (sent) {
    return (
      <div className="w-full text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
          <MailCheck className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight">Check your email</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          If an account exists for that address, we sent a link to reset your
          password.
        </p>
        <Link
          href="/login"
          className="mt-6 inline-block text-sm font-medium text-foreground hover:underline"
        >
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="mb-8 text-center">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Forgot password?
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Enter your email and we&apos;ll send you a reset link
        </p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        <Input
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          leadingIcon={<Mail className="h-4 w-4" />}
          trailingIcon={
            errors.email ? <AlertCircle className="h-4 w-4 text-destructive" /> : undefined
          }
          error={errors.email?.message}
          disabled={isSubmitting}
          {...register('email')}
        />

        {serverError && (
          <div
            className="rounded-md bg-destructive/10 p-3 text-sm text-destructive"
            role="alert"
          >
            {serverError}
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting || remaining > 0}
          className="flex h-10 w-full items-center justify-center rounded-md bg-primary-action px-8 text-sm font-medium text-primary-foreground shadow transition-colors hover:bg-primary-action-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              Sending...
            </>
          ) : (
            remaining > 0 ? 'Try again in ' + remaining + 's' : 'Send reset link'
          )}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        Remembered it?{' '}
        <Link href="/login" className="font-medium text-foreground hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
