import { auth } from '../firebase';

export interface AuthedPostOptions {
  localOnly?: boolean;
  signal?: AbortSignal;
}

/**
 * Sends a same-origin JSON POST request with the signed-in user's fresh
 * Firebase Auth ID token (`Authorization: Bearer ...`) and an explicit
 * `X-Requested-With` custom header for anti-CSRF defense in depth.
 */
export async function authedPostJson(
  url: string,
  body: unknown,
  options: AuthedPostOptions = {},
): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'CredFlow',
  };

  if (options.localOnly) {
    headers['X-CredFlow-Local-Only'] = '1';
  }

  const currentUser = auth.currentUser;
  if (currentUser) {
    const idToken = await currentUser.getIdToken().catch(() => null);
    if (idToken) {
      headers.Authorization = `Bearer ${idToken}`;
    }
  }

  return fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers,
    body: JSON.stringify(body),
    signal: options.signal,
  });
}
