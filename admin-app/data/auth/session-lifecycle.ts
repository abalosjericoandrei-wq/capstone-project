export const AUTH_DEADLINE_MS = 1500;

export function authCookieKey(url: string) {
  return `sb-${new URL(url).hostname.split('.')[0]}-auth-token`;
}

export function isSessionCookie(name: string, key: string) {
  return name === key || (name.startsWith(key + '.') && /^\d+$/.test(name.slice(key.length + 1)));
}

export function isAuthCookie(name: string, key: string) {
  if (isSessionCookie(name, key)) return true;
  return name.startsWith(key + '-') &&
    /^-(?:code-verifier|flows-code-verifier|flow-[\w-]+-code-verifier)(?:\.\d+)?$/.test(name.slice(key.length));
}

export async function withAuthDeadline<T>(
  operation: Promise<T>,
  milliseconds = AUTH_DEADLINE_MS,
): Promise<T | undefined> {
  let cancelTimeout: (() => void) | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<undefined>((resolve) => {
        const timeout = setTimeout(resolve, milliseconds);
        cancelTimeout = () => clearTimeout(timeout);
      }),
    ]);
  } finally {
    cancelTimeout?.();
  }
}
