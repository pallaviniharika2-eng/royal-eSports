import { useMemo } from 'react';
import {
  FIREBASE_CONFIG,
  FIRESTORE_COLLECTIONS,
  FirebaseReadinessState,
  buildFirestoreRestBaseUrl,
  getFirebaseReadinessState,
  isFirebaseConfigured,
} from '../config/firebase';

export function normalizeAuthOrCloudError(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : '';
  const msg = raw.trim();
  const lower = msg.toLowerCase();

  if (!msg) return fallback;

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('network request failed')
  ) {
    return 'Unable to reach the ROYAL ESPORTS server. Check your internet connection and try again.';
  }

  if (lower.includes('auth/invalid-credential') || lower.includes('auth/wrong-password')) {
    return 'Invalid credentials. Check your email/username and password.';
  }
  if (lower.includes('auth/user-not-found')) {
    return 'No account found with those details. Check your login ID or create a new Player account.';
  }
  if (lower.includes('auth/email-already-in-use')) {
    return 'An account with this email or identifier already exists. Try signing in instead.';
  }
  if (lower.includes('auth/weak-password')) {
    return 'Password is too short. Use at least 6 characters.';
  }
  if (lower.includes('auth/too-many-requests')) {
    return 'Too many attempts. Please wait a moment before trying again.';
  }
  if (lower.includes('permission-denied') || lower.includes('permission_denied')) {
    return 'Permission denied for this operation. Verify your account role and access rights.';
  }
  if (lower.includes('unavailable') || lower.includes('client is offline')) {
    return 'Cloud database is currently unreachable. Falling back to local server connection.';
  }
  if (lower.startsWith('unexpected token') || lower.includes('json')) {
    return 'Server returned an unexpected response. Please try again in a moment.';
  }

  return msg;
}

export interface CloudPersistenceAdapterStatus {
  configured: boolean;
  mode: 'firebase' | 'server_fallback';
  firestoreEndpoint: string | null;
  collections: typeof FIRESTORE_COLLECTIONS;
}

/**
 * Clean persistence and Firebase readiness abstraction.
 * Allows plugging in live Firebase credentials in FIREBASE_CONFIG without rewriting UI views,
 * while guaranteeing clean fallback to the built-in backend for players, matches, slots,
 * room vault details, results, and wallet/payout records.
 */
export const cloudPersistenceService = {
  getStatus(): CloudPersistenceAdapterStatus {
    const readiness = getFirebaseReadinessState();
    return {
      configured: readiness.configured,
      mode: readiness.mode,
      firestoreEndpoint: buildFirestoreRestBaseUrl(FIREBASE_CONFIG),
      collections: readiness.collections,
    };
  },

  async checkCloudReachability(): Promise<{
    reachable: boolean;
    mode: 'firebase' | 'server_fallback';
    warning?: string;
  }> {
    if (!isFirebaseConfigured(FIREBASE_CONFIG)) {
      return {
        reachable: true,
        mode: 'server_fallback',
      };
    }
    const baseUrl = buildFirestoreRestBaseUrl(FIREBASE_CONFIG);
    if (!baseUrl) {
      return {
        reachable: false,
        mode: 'server_fallback',
        warning: 'Firebase project ID is invalid. Using built-in server persistence.',
      };
    }
    try {
      const probe = await fetch(
        `${baseUrl}/${FIRESTORE_COLLECTIONS.matches}?pageSize=1&key=${encodeURIComponent(
          FIREBASE_CONFIG.apiKey
        )}`,
        { method: 'GET' }
      );
      if (probe.ok || probe.status === 401 || probe.status === 403) {
        return { reachable: true, mode: 'firebase' };
      }
      return {
        reachable: false,
        mode: 'server_fallback',
        warning: 'Cloud Firestore check returned non-OK status; using built-in persistence.',
      };
    } catch {
      return {
        reachable: false,
        mode: 'server_fallback',
        warning: 'Firebase unreachable; using built-in persistence fallback.',
      };
    }
  },
};

export function useFirebaseReadiness(): FirebaseReadinessState & { statusLabel: string } {
  return useMemo(() => {
    const state = getFirebaseReadinessState();
    return {
      ...state,
      statusLabel: state.configured
        ? `Firebase Ready (${state.projectId})`
        : 'Server Persistence Active (Firebase Config Slot Ready)',
    };
  }, []);
}
