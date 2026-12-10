import { Session, User } from '@supabase/supabase-js';
import { makeRedirectUri } from 'expo-auth-session';
import * as Haptics from 'expo-haptics';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { useAlertDialog } from '@/context/alert-dialog-context';
import { supabase } from '@/utils/supabase';

WebBrowser.maybeCompleteAuthSession();

const APP_SCHEMES = ['price-checker-dev', 'price-checker-alpha', 'price-checker'] as const;

async function resolveRedirectUri(): Promise<string> {
  if (Platform.OS === 'web') {
    return makeRedirectUri({ path: 'auth/callback' });
  }

  if (__DEV__) {
    const devUrl = 'price-checker-dev://auth/callback';
    try {
      if (await Linking.canOpenURL(devUrl)) {
        return devUrl;
      }
    } catch {
      // Fall through to default resolution
    }
  }

  const defaultUrl = makeRedirectUri({ path: 'auth/callback' });
  try {
    if (await Linking.canOpenURL(defaultUrl)) {
      return defaultUrl;
    }
  } catch {
    // Fall through to checking known variant schemes
  }

  for (const scheme of APP_SCHEMES) {
    const candidate = `${scheme}://auth/callback`;
    try {
      if (await Linking.canOpenURL(candidate)) {
        return candidate;
      }
    } catch {
      // Continue checking remaining schemes
    }
  }

  return defaultUrl;
}

export type UserRole = 'owner' | 'developer' | 'admin' | 'editor';
export type UserAccessStatus = 'approved' | 'pending' | 'banned';

export const ROLE_RANK: Record<UserRole, number> = {
  owner: 4,
  developer: 3,
  admin: 2,
  editor: 1,
};

export const ROLE_OPTIONS: { value: UserRole; label: string; description: string }[] = [
  { value: 'editor', label: 'Editor', description: 'Can add & edit products, stores, and prices' },
  { value: 'admin', label: 'Admin', description: 'Can edit/delete catalog items & manage Editors' },
  { value: 'developer', label: 'Developer', description: 'Can edit/delete catalog items & manage Admins/Editors' },
  { value: 'owner', label: 'Owner', description: 'Full access including managing all roles' },
];

export function formatRoleLabel(role: UserRole | null | undefined): string {
  switch (role) {
    case 'owner':
      return 'Owner';
    case 'developer':
      return 'Developer';
    case 'admin':
      return 'Admin';
    case 'editor':
      return 'Editor';
    default:
      return 'Member';
  }
}

type AuthPromptState = {
  open: boolean;
  feature?: string;
  mode?: 'default' | 'banned';
};

function isBannedAuthError(code?: string | null, message?: string | null): boolean {
  const normalizedCode = (code ?? '').toLowerCase();
  const normalizedMessage = (message ?? '').toLowerCase();
  return (
    normalizedCode === 'user_banned' ||
    normalizedMessage.includes('user is banned') ||
    normalizedMessage.includes('user_banned') ||
    normalizedMessage.includes('banned')
  );
}

function isDeletedAuthUserError(code?: string | null, message?: string | null): boolean {
  const normalizedCode = (code ?? '').toLowerCase();
  const normalizedMessage = (message ?? '').toLowerCase();
  return (
    normalizedCode === 'user_not_found' ||
    normalizedMessage.includes('user from sub claim in jwt does not exist') ||
    normalizedMessage.includes('user not found') ||
    normalizedMessage.includes('user_not_found')
  );
}

type RevokeAccountOptions = {
  showDeletedAlert?: boolean;
};

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  role: UserRole | null;
  accessStatus: UserAccessStatus | null;
  isAuthenticated: boolean;
  isApproved: boolean;
  isBanned: boolean;
  canEdit: boolean;
  canDeleteProduct: boolean;
  canDeleteVendor: boolean;
  canManageUsers: boolean;
  isLoading: boolean;
  isCheckingApproval: boolean;
  isSigningIn: boolean;
  authPrompt: AuthPromptState;
  signInWithGoogle: () => Promise<boolean>;
  signOut: () => Promise<void>;
  handleAccountRevoked: (
    reason: 'banned' | 'deleted',
    options?: RevokeAccountOptions
  ) => Promise<void>;
  refreshApproval: () => Promise<boolean>;
  openAuthPrompt: (feature?: string) => void;
  closeAuthPrompt: () => void;
  requireAuth: (action: () => void, feature?: string) => void;
  registerBeforeSignOut: (handler: () => Promise<void>) => () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function parseCallbackParams(url: string): Record<string, string> {
  const params: Record<string, string> = {};
  const extract = (segment: string) => {
    if (!segment) return;
    for (const pair of segment.split('&')) {
      if (!pair) continue;
      const eqIdx = pair.indexOf('=');
      if (eqIdx === -1) continue;
      const key = decodeURIComponent(pair.slice(0, eqIdx));
      const value = decodeURIComponent(pair.slice(eqIdx + 1).replace(/\+/g, ' '));
      params[key] = value;
    }
  };

  const hashIdx = url.indexOf('#');
  const withoutHash = hashIdx >= 0 ? url.slice(0, hashIdx) : url;
  const hashPart = hashIdx >= 0 ? url.slice(hashIdx + 1) : '';
  const queryIdx = withoutHash.indexOf('?');
  const queryPart = queryIdx >= 0 ? withoutHash.slice(queryIdx + 1) : '';

  extract(queryPart);
  extract(hashPart);

  return params;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { showAlert } = useAlertDialog();
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<UserRole | null>(null);
  const [accessStatus, setAccessStatus] = useState<UserAccessStatus | null>(null);
  const [isApproved, setIsApproved] = useState(false);
  const [isBanned, setIsBanned] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isCheckingApproval, setIsCheckingApproval] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authPrompt, setAuthPrompt] = useState<AuthPromptState>({ open: false });
  const beforeSignOutHandlersRef = useRef<Set<() => Promise<void>>>(new Set());
  const sessionUserIdRef = useRef<string | null>(null);
  const lastRevocationKeyRef = useRef<string | null>(null);
  const lastDeletedAlertAtRef = useRef<number>(0);

  useEffect(() => {
    const nextUserId = session?.user?.id ?? null;
    sessionUserIdRef.current = nextUserId;
    if (nextUserId) {
      lastRevocationKeyRef.current = null;
    }
  }, [session?.user?.id]);

  const registerBeforeSignOut = useCallback((handler: () => Promise<void>) => {
    beforeSignOutHandlersRef.current.add(handler);
    return () => {
      beforeSignOutHandlersRef.current.delete(handler);
    };
  }, []);

  const runBeforeSignOutHooks = useCallback(async () => {
    const handlers = Array.from(beforeSignOutHandlersRef.current);
    if (handlers.length === 0) return;

    // Cap cleanup wait so offline/slow networks never block sign-out
    await Promise.race([
      Promise.allSettled(handlers.map((fn) => fn())),
      new Promise<void>((resolve) => setTimeout(resolve, 3000)),
    ]);
  }, []);

  // Signs out the revoked account locally without blocking the physical device.
  // Another account can sign in immediately, or the same account can return once unbanned.
  const handleAccountRevoked = useCallback(
    async (reason: 'banned' | 'deleted', options?: RevokeAccountOptions) => {
      const activeUserId = sessionUserIdRef.current;
      const revocationKey = `${reason}:${activeUserId ?? 'guest'}`;
      const alreadyHandledForActiveUser =
        activeUserId !== null && lastRevocationKeyRef.current === revocationKey;

      if (activeUserId !== null) {
        lastRevocationKeyRef.current = revocationKey;
        sessionUserIdRef.current = null;
        try {
          await supabase.auth.signOut({ scope: 'local' });
        } catch (error) {
          console.warn('[Auth] Local sign-out during account revocation failed:', error);
        }
      }

      setSession(null);
      setIsApproved(false);
      setIsBanned(false);
      setRole(null);
      setAccessStatus(null);
      setIsCheckingApproval(false);

      if (reason === 'banned') {
        setAuthPrompt({ open: true, mode: 'banned' });
        return;
      }

      setAuthPrompt({ open: false });
      const now = Date.now();
      if (
        options?.showDeletedAlert &&
        !alreadyHandledForActiveUser &&
        now - lastDeletedAlertAtRef.current > 5000
      ) {
        lastDeletedAlertAtRef.current = now;
        showAlert({
          title: 'Account Deleted',
          description:
            'Your account has been permanently deleted by an administrator. You have been signed out and can continue browsing as a guest.',
          destructive: true,
        });
      }
    },
    [showAlert]
  );

  const refreshApproval = useCallback(async (): Promise<boolean> => {
    setIsCheckingApproval(true);
    try {
      const { data, error } = await supabase.rpc('get_my_access');

      if (!error) {
        const row = Array.isArray(data) ? data[0] : data;
        const approved = Boolean(row?.is_approved);
        const banned = Boolean(row?.is_banned);
        const resolvedRole = (row?.role as UserRole | null) ?? null;
        const resolvedStatus = (row?.status as UserAccessStatus | null) ?? 'pending';

        if (banned) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          await handleAccountRevoked('banned');
          return false;
        }

        // If no approved/banned row exists, verify the auth user wasn't deleted while offline/closed
        if (!approved && sessionUserIdRef.current) {
          const { error: userError } = await supabase.auth.getUser();
          if (userError) {
            const errorCode = (userError as { code?: string }).code;
            if (isBannedAuthError(errorCode, userError.message)) {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
              await handleAccountRevoked('banned');
              return false;
            }
            if (isDeletedAuthUserError(errorCode, userError.message)) {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
              await handleAccountRevoked('deleted', { showDeletedAlert: true });
              return false;
            }
          }
        }

        setIsApproved(approved);
        setIsBanned(false);
        setRole(resolvedRole);
        setAccessStatus(resolvedStatus);

        if (approved) {
          setAuthPrompt({ open: false });
        }
        return approved;
      }

      // Fallback if get_my_access() SQL migration has not been run yet
      const { data: fallbackData, error: fallbackError } = await supabase.rpc('is_approved_user');
      if (fallbackError) {
        console.error('Failed to check account approval status:', fallbackError);
        setIsApproved(false);
        setIsBanned(false);
        setRole(null);
        setAccessStatus('pending');
        return false;
      }

      const approved = Boolean(fallbackData);
      setIsApproved(approved);
      setIsBanned(false);
      setRole(approved ? 'editor' : null);
      setAccessStatus(approved ? 'approved' : 'pending');
      if (approved) {
        setAuthPrompt({ open: false });
      }
      return approved;
    } catch (error) {
      console.error('Unexpected error checking account approval:', error);
      setIsApproved(false);
      setIsBanned(false);
      setRole(null);
      setAccessStatus('pending');
      return false;
    } finally {
      setIsCheckingApproval(false);
    }
  }, [handleAccountRevoked]);

  useEffect(() => {
    let isMounted = true;

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (error) {
          console.error('Failed to restore Supabase auth session:', error);
        }
        if (isMounted) {
          setSession(data.session ?? null);
          setIsLoading(false);
        }
      })
      .catch((error) => {
        console.error('Unexpected error restoring auth session:', error);
        if (isMounted) {
          setIsLoading(false);
        }
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      sessionUserIdRef.current = nextSession?.user?.id ?? null;
      setSession(nextSession);
      if (!nextSession?.user) {
        setIsApproved(false);
        setIsBanned(false);
        setRole(null);
        setAccessStatus(null);
        setIsCheckingApproval(false);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session?.user) {
      setIsApproved(false);
      setIsBanned(false);
      setRole(null);
      setAccessStatus(null);
      setIsCheckingApproval(false);
      return;
    }

    void refreshApproval();
  }, [session?.user?.id, refreshApproval]);

  const openAuthPrompt = useCallback((feature?: string) => {
    setAuthPrompt({ open: true, feature });
  }, []);

  const closeAuthPrompt = useCallback(() => {
    setAuthPrompt({ open: false });
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    if (isSigningIn) return false;
    setIsSigningIn(true);

    try {
      // Log out any currently active user before switching accounts
      if (session?.user) {
        await runBeforeSignOutHooks();
        const { error: signOutError } = await supabase.auth.signOut();
        if (signOutError) {
          await supabase.auth.signOut({ scope: 'local' });
        }
        setSession(null);
        setIsApproved(false);
        setIsBanned(false);
        setRole(null);
        setAccessStatus(null);
      }

      const redirectTo = await resolveRedirectUri();
      if (__DEV__) {
        console.log('[Auth] OAuth redirectTo:', redirectTo);
      }

      if (Platform.OS === 'web') {
        const { error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo,
            queryParams: {
              access_type: 'offline',
              prompt: 'select_account',
            },
          },
        });

        if (error) throw error;
        return true;
      }

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          queryParams: {
            access_type: 'offline',
            prompt: 'select_account',
          },
        },
      });

      if (error) throw error;
      if (!data?.url) {
        throw new Error('Could not start Google sign-in. No OAuth URL was returned.');
      }

      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);

      if (result.type !== 'success' || !result.url) {
        return false;
      }

      const params = parseCallbackParams(result.url);

      if (params.error) {
        if (isBannedAuthError(params.error_code, params.error_description || params.error)) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          setAuthPrompt({ open: true, mode: 'banned' });
          return false;
        }
        throw new Error(params.error_description || params.error);
      }

      if (params.code) {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(params.code);
        if (exchangeError) {
          if (
            isBannedAuthError(
              (exchangeError as { code?: string }).code,
              exchangeError.message
            )
          ) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            setAuthPrompt({ open: true, mode: 'banned' });
            return false;
          }
          throw exchangeError;
        }
      } else if (params.access_token && params.refresh_token) {
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: params.access_token,
          refresh_token: params.refresh_token,
        });
        if (sessionError) {
          if (
            isBannedAuthError(
              (sessionError as { code?: string }).code,
              sessionError.message
            )
          ) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            setAuthPrompt({ open: true, mode: 'banned' });
            return false;
          }
          throw sessionError;
        }
      } else {
        throw new Error('Google sign-in completed without returning session credentials.');
      }

      setAuthPrompt((prev) => ({ ...prev, mode: 'default' }));
      const approved = await refreshApproval();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setAuthPrompt((prev) => {
        if (prev.mode === 'banned') return prev;
        return approved || !prev.feature ? { open: false } : prev;
      });
      return true;
    } catch (error) {
      const errorCode =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code ?? '')
          : undefined;
      const message =
        error instanceof Error ? error.message : 'Unable to sign in with Google. Please try again.';

      if (isBannedAuthError(errorCode, message)) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        setAuthPrompt({ open: true, mode: 'banned' });
        return false;
      }

      console.warn('Google sign-in failed:', message);
      showAlert({
        title: 'Sign-In Failed',
        description: message,
        destructive: true,
      });
      return false;
    } finally {
      setIsSigningIn(false);
    }
  }, [isSigningIn, session?.user, refreshApproval, runBeforeSignOutHooks, showAlert]);

  const signOut = useCallback(async () => {
    try {
      await runBeforeSignOutHooks();
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      setIsApproved(false);
      setIsBanned(false);
      setRole(null);
      setAccessStatus(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Could not sign out. Please try again.';
      console.warn('Sign-out failed:', message);
      showAlert({
        title: 'Sign-Out Failed',
        description: message,
        destructive: true,
      });
    }
  }, [runBeforeSignOutHooks, showAlert]);

  const isAuthenticated = Boolean(session?.user);
  const canEdit = isAuthenticated && isApproved && !isBanned;
  const canManageUsers =
    canEdit && (role === 'owner' || role === 'developer' || role === 'admin');
  const canDeleteProduct = canManageUsers;
  const canDeleteVendor = canManageUsers;

  const requireAuth = useCallback(
    (action: () => void, feature?: string) => {
      if (canEdit) {
        action();
      } else {
        Haptics.selectionAsync();
        openAuthPrompt(feature);
      }
    },
    [canEdit, openAuthPrompt]
  );

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        role,
        accessStatus,
        isAuthenticated,
        isApproved,
        isBanned,
        canEdit,
        canDeleteProduct,
        canDeleteVendor,
        canManageUsers,
        isLoading,
        isCheckingApproval,
        isSigningIn,
        authPrompt,
        signInWithGoogle,
        signOut,
        handleAccountRevoked,
        refreshApproval,
        openAuthPrompt,
        closeAuthPrompt,
        requireAuth,
        registerBeforeSignOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
