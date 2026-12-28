import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  serverTimestamp,
  collection,
  query,
  where,
  limit,
  getDocs,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import blueprint from '../../firebase-blueprint.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

const USER_SCHEMA = blueprint.entities.UserPreferenceProfile.properties;
const FEEDBACK_SCHEMA = blueprint.entities.ExperienceFeedback.properties;
const ID_REGEX = new RegExp(USER_SCHEMA.uid.pattern);

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, USER_SCHEMA.uid.maxLength);
  if (!ID_REGEX.test(cleaned)) {
    throw new Error('Invalid identifier format.');
  }
  return cleaned;
}

export async function signInWithGooglePopup(): Promise<{
  idToken: string;
  firebaseUser: FirebaseUser;
}> {
  const credential = await signInWithPopup(auth, googleProvider);
  const idToken = await credential.user.getIdToken();
  return { idToken, firebaseUser: credential.user };
}

export async function signOutFirebaseSession(): Promise<void> {
  if (auth.currentUser) {
    await firebaseSignOut(auth);
  }
}

export async function syncUserPreferenceProfile(input: {
  displayName: string;
  theme: 'light' | 'dark';
  compactDensity: boolean;
}): Promise<void> {
  const current = auth.currentUser;
  if (!current || !current.emailVerified || !current.email) return;

  const uid = sanitizeId(current.uid);
  const displayName = input.displayName.trim().slice(0, USER_SCHEMA.displayName.maxLength);
  const safeDisplayName = displayName.length >= USER_SCHEMA.displayName.minLength ? displayName : 'CryptoChat User';
  const email = current.email.trim().slice(0, USER_SCHEMA.email.maxLength);
  const theme = input.theme === 'dark' ? 'dark' : 'light';
  const path = `users/${uid}`;

  try {
    const userDocRef = doc(db, 'users', uid);
    const snap = await getDoc(userDocRef);
    if (!snap.exists()) {
      await setDoc(userDocRef, {
        uid,
        displayName: safeDisplayName,
        email,
        theme,
        compactDensity: Boolean(input.compactDensity),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userDocRef, {
        displayName: safeDisplayName,
        theme,
        compactDensity: Boolean(input.compactDensity),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function submitExperienceFeedbackToFirestore(input: {
  id: string;
  rating: number;
  category: 'messaging' | 'security' | 'mobile' | 'general';
  comment: string;
}): Promise<boolean> {
  const current = auth.currentUser;
  if (!current || !current.emailVerified) return false;

  const feedbackId = sanitizeId(input.id);
  const authorId = sanitizeId(current.uid);
  const boundedRating = Math.min(5, Math.max(1, Math.round(input.rating)));
  const comment = input.comment.trim().slice(0, FEEDBACK_SCHEMA.comment.maxLength);
  const path = `feedback/${feedbackId}`;

  try {
    await setDoc(doc(db, 'feedback', feedbackId), {
      id: feedbackId,
      authorId,
      rating: boundedRating,
      category: input.category,
      comment,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadMyFirestoreFeedback(): Promise<
  Array<{ id: string; rating: number; category: string; comment: string }>
> {
  const current = auth.currentUser;
  if (!current || !current.emailVerified) return [];
  const path = 'feedback';
  try {
    const q = query(
      collection(db, path),
      where('authorId', '==', current.uid),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        rating: Number(data.rating || 5),
        category: String(data.category || 'general'),
        comment: String(data.comment || ''),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
