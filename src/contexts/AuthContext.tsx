import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  mapAuthErrorMessage,
  sendPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signOutUser,
  signUpWithEmail,
} from '../services/auth.ts';
import { auth } from '../services/firebase.ts';
import { subscribeUserProfile, upsertUserProfile } from '../services/firestoreChat.ts';
import { resolveEffectiveAvatarUrl, type UserProfileData } from '../utils/profileAvatar.ts';

interface AuthContextValue {
  user: User | null;
  profile: UserProfileData | null;
  avatarUrl: string | null;
  hasCustomAvatar: boolean;
  authReady: boolean;
  isAuthenticated: boolean;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (email: string, password: string, displayName?: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  applyAvatarChange: (patch: {
    photoURL: string;
    photoStoragePath: string;
    avatarCleared: boolean;
  }) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileData | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (nextUser) => {
        setUser(nextUser);
        if (!nextUser) {
          setProfile(null);
        }
        setAuthReady(true);
        if (nextUser) {
          void upsertUserProfile(nextUser).catch(() => {
            // Non-fatal on startup; cloud sync banner surfaces permission/offline issues
          });
        }
      },
      () => {
        setUser(null);
        setProfile(null);
        setAuthReady(true);
      }
    );
    return unsubscribe;
  }, []);

  // Real-time Firestore profile listener for instant cross-device avatar sync
  useEffect(() => {
    if (!user || !authReady) {
      if (!user) setProfile(null);
      return;
    }

    let cancelled = false;
    let unsubscribe: (() => void) | null = null;

    void auth.authStateReady().then(() => {
      if (cancelled || auth.currentUser?.uid !== user.uid) return;
      unsubscribe = subscribeUserProfile(
        user.uid,
        user,
        (nextProfile) => {
          if (!cancelled) setProfile(nextProfile);
        },
        () => {
          // Keep last known profile/auth fallback on transient errors
        }
      );
    });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [user, authReady]);

  const applyAvatarChange = useCallback(
    (patch: { photoURL: string; photoStoragePath: string; avatarCleared: boolean }) => {
      if (!user) return;
      setProfile((prev) => ({
        uid: user.uid,
        email: prev?.email ?? user.email ?? '',
        displayName:
          prev?.displayName ??
          user.displayName ??
          (user.email ? user.email.split('@')[0] : 'Commander'),
        photoURL: patch.photoURL,
        photoStoragePath: patch.photoStoragePath,
        avatarCleared: patch.avatarCleared,
        updatedAt: Date.now(),
      }));
    },
    [user]
  );

  const avatarUrl = useMemo(
    () =>
      resolveEffectiveAvatarUrl({
        profile,
        authPhotoURL: user?.photoURL ?? null,
      }),
    [profile, user?.photoURL]
  );

  const hasCustomAvatar = Boolean(avatarUrl);

  const loginWithGoogle = useCallback(async () => {
    try {
      const signedIn = await signInWithGoogle();
      void upsertUserProfile(signedIn).catch(() => {});
    } catch (error) {
      throw new Error(mapAuthErrorMessage(error));
    }
  }, []);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    try {
      const signedIn = await signInWithEmail(email, password);
      void upsertUserProfile(signedIn).catch(() => {});
    } catch (error) {
      throw new Error(mapAuthErrorMessage(error));
    }
  }, []);

  const registerWithEmail = useCallback(
    async (email: string, password: string, displayName?: string) => {
      try {
        const created = await signUpWithEmail(email, password, displayName);
        void upsertUserProfile(created).catch(() => {});
      } catch (error) {
        throw new Error(mapAuthErrorMessage(error));
      }
    },
    []
  );

  const resetPassword = useCallback(async (email: string) => {
    try {
      await sendPasswordReset(email);
    } catch (error) {
      throw new Error(mapAuthErrorMessage(error));
    }
  }, []);

  const logout = useCallback(async () => {
    await signOutUser();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      avatarUrl,
      hasCustomAvatar,
      authReady,
      isAuthenticated: Boolean(user),
      loginWithGoogle,
      loginWithEmail,
      registerWithEmail,
      resetPassword,
      logout,
      applyAvatarChange,
    }),
    [
      user,
      profile,
      avatarUrl,
      hasCustomAvatar,
      authReady,
      loginWithGoogle,
      loginWithEmail,
      registerWithEmail,
      resetPassword,
      logout,
      applyAvatarChange,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
