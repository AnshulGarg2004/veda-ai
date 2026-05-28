"use client";

import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAnalytics, isSupported, type Analytics } from "firebase/analytics";
import {
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User
} from "firebase/auth";
import { useEffect, useState } from "react";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
};

let app: FirebaseApp | undefined;
let analytics: Analytics | undefined;

export type FirebaseUserProfile = Pick<User, "uid" | "displayName" | "email" | "photoURL">;

function isConfigReady() {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId && firebaseConfig.appId);
}

export function getFirebaseApp() {
  if (!isConfigReady()) return null;

  if (!app) {
    app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  }

  return app;
}

export function getFirebaseAuth() {
  const firebaseApp = getFirebaseApp();
  return firebaseApp ? getAuth(firebaseApp) : null;
}

export async function getFirebaseAnalytics() {
  const firebaseApp = getFirebaseApp();
  if (!firebaseApp || !firebaseConfig.measurementId) return null;

  if (analytics) return analytics;

  const supported = await isSupported().catch(() => false);
  if (!supported) return null;

  analytics = getAnalytics(firebaseApp);
  return analytics;
}

export function useFirebaseAuth() {
  const auth = getFirebaseAuth();
  const [user, setUser] = useState<FirebaseUserProfile | null>(() => auth?.currentUser ?? null);
  const [loading, setLoading] = useState(() => Boolean(auth));

  useEffect(() => {
    if (!auth) {
      return;
    }

    return onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setLoading(false);
    });
  }, [auth]);

  const authError = isConfigReady()
    ? null
    : "Firebase is not configured. Add the NEXT_PUBLIC_FIREBASE_* values to your environment file.";

  const signIn = async (email: string, password: string) => {
    if (!auth) throw new Error(authError ?? "Firebase auth is unavailable.");
    await signInWithEmailAndPassword(auth, email, password);
  };

  const signUp = async (email: string, password: string, displayName?: string) => {
    if (!auth) throw new Error(authError ?? "Firebase auth is unavailable.");
    const credential = await createUserWithEmailAndPassword(auth, email, password);
    if (displayName?.trim()) {
      await updateProfile(credential.user, { displayName: displayName.trim() });
    }
  };

  const signOutUser = async () => {
    if (!auth) return;
    await signOut(auth);
  };

  return {
    user,
    loading,
    signIn,
    signUp,
    signOut: signOutUser,
    authConfigured: isConfigReady(),
    authError
  };
}