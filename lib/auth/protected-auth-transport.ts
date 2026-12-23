export type AuthResponseDiagnostics = { providerAttemptCount: number | null };

// Observe the response only. Never retry a non-idempotent Auth request, clone its
// body, redeem its CAPTCHA locally, or log request headers/credentials.
export function singleAttemptAuthFetch(
  observe: (diagnostics: AuthResponseDiagnostics) => void,
  fetcher: typeof fetch = globalThis.fetch,
): typeof fetch {
  return async (input, init) => {
    const response = await fetcher(input, init);
    const value = response.headers.get("x-envoy-attempt-count");
    const count = value && /^[1-9][0-9]{0,2}$/.test(value) ? Number(value) : null;
    observe({ providerAttemptCount: count });
    return response;
  };
}
