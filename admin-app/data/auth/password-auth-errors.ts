import { isVerificationRateLimited } from './verification-email.ts';

const messages = {
  login: 'Too many sign-in requests. Please wait before trying again.',
  signup: 'Too many verification requests. Please wait before trying again.',
  reset: 'Too many password reset requests. Please wait 60 seconds before trying again.',
};

export function passwordRateLimitError(flow: keyof typeof messages) {
  return { success: false as const, error: messages[flow], rateLimited: true };
}

export function mapPasswordRateLimit(error: { code?: string; status?: number }, flow: keyof typeof messages) {
  return isVerificationRateLimited(error) ? passwordRateLimitError(flow) : null;
}
