/**
 * FreshTrack AI - Typed API Client with Automatic Static/Offline Fallback
 * Uses the Express/SQLite API when available and transparently switches to
 * standalone client-side persistence when hosted as a static site (e.g. Vercel,
 * Netlify, GitHub Pages) or when backend calls are unavailable.
 */

import { handleLocalApiRequest } from './localStore';

let standaloneLocalMode = false;
let backendJsonConfirmed = false;

export function isStandaloneLocalMode(): boolean {
  return standaloneLocalMode;
}

export function resetApiModeForTests(forceLocal = false): void {
  standaloneLocalMode = forceLocal;
  backendJsonConfirmed = false;
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  if (standaloneLocalMode) {
    return handleLocalApiRequest<T>(url, options);
  }

  try {
    const res = await fetch(url, {
      credentials: 'include',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
        ...(options.headers || {}),
      },
      ...options,
    });

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const isJson = contentType.includes('application/json');

    // Static hosts (Vercel/Netlify/GitHub Pages) either return HTML SPA rewrites (200/404)
    // or 404/405/501 for /api/* routes. Switch seamlessly into standalone local mode.
    if (!isJson || (!backendJsonConfirmed && (res.status === 404 || res.status === 405 || res.status >= 500))) {
      standaloneLocalMode = true;
      return handleLocalApiRequest<T>(url, options);
    }

    backendJsonConfirmed = true;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
    }
    return data as T;
  } catch (err) {
    // Preserve deliberate backend HTTP validation/not-found errors once server JSON responded
    if (backendJsonConfirmed && err instanceof Error && !/fetch|network|failed to fetch/i.test(err.message)) {
      throw err;
    }
    standaloneLocalMode = true;
    return handleLocalApiRequest<T>(url, options);
  }
}
