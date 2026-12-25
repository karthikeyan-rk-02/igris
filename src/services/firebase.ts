import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  type Auth,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyCW7zUovF06QaoJzSxvhWZrpfgBI1vQmn8',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'igris-4268b.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'igris-4268b',
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'igris-4268b.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '307829867773',
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID || '1:307829867773:web:d1118b55cb7dbff93dea94',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-5KDY9Q09KB',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId
);

const app: FirebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const auth: Auth = getAuth(app);

// Keep users signed in across browser restarts and tabs
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // Ignore if browser storage persistence is restricted (e.g., private iframe mode)
});

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let firestoreDb: Firestore;
try {
  // Enable multi-tab offline cache so edits/messages queue offline and sync when reconnected
  firestoreDb = initializeFirestore(app, {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  });
} catch {
  // Already initialized (e.g., HMR/strict-mode reload) or IndexedDB unavailable
  firestoreDb = getFirestore(app);
}

export const db: Firestore = firestoreDb;
export const storage: FirebaseStorage = getStorage(app);
export { app };
