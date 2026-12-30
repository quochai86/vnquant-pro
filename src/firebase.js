import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  query,
  where,
  writeBatch
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write'
});

export function handleFirestoreError(error, operationType, path) {
  const u = auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid ?? null,
      email: u?.email ?? null,
      emailVerified: u?.emailVerified ?? null,
      isAnonymous: u?.isAnonymous ?? null,
      tenantId: u?.tenantId ?? null,
      providerInfo: u?.providerData?.map((p) => ({
        providerId: p.providerId,
        email: p.email
      })) || []
    }
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getStandaloneUrl() {
  const u = new URL(window.location.href);
  if (u.hostname === '127.0.0.1') {
    u.hostname = 'localhost';
  }
  return u.toString();
}

export function normalizeLocalhostOrigin() {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return true;
  }
  return false;
}

export function isEmbeddedFrame() {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export async function signInWithGoogle() {
  if (normalizeLocalhostOrigin()) {
    return { redirected: true };
  }
  try {
    const provider = new GoogleAuthProvider();
    const result = await signInWithPopup(auth, provider);
    return { user: result.user, fallbackUrl: null, errorCode: null };
  } catch (err) {
    const code = err?.code || 'auth/unknown';
    const needsBrowserFallback =
      isEmbeddedFrame() ||
      code === 'auth/popup-blocked' ||
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      code === 'auth/unauthorized-domain';
    return {
      user: null,
      errorCode: code,
      errorMessage: err?.message || String(err),
      fallbackUrl: needsBrowserFallback ? getStandaloneUrl() : null
    };
  }
}

export async function signOutUser() {
  await signOut(auth);
}

export function subscribeAuth(callback) {
  return onAuthStateChanged(auth, callback);
}

export async function loadUserAccount(uid) {
  const portfolioPath = `portfolios/${uid}`;
  let portfolioData = null;
  try {
    const snap = await getDoc(doc(db, 'portfolios', uid));
    if (snap.exists()) {
      portfolioData = { id: snap.id, ...snap.data() };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, portfolioPath);
  }

  if (!portfolioData) {
    return { portfolio: null, trades: [], dailyLogs: [] };
  }

  let trades = [];
  try {
    const qTrades = query(collection(db, 'trades'), where('ownerId', '==', uid));
    const snapTrades = await getDocs(qTrades);
    trades = snapTrades.docs.map((d) => ({ docId: d.id, ...d.data() }));
    trades.sort((a, b) => (a.seqId || 0) - (b.seqId || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'trades');
  }

  let dailyLogs = [];
  try {
    const qLogs = query(collection(db, 'dailyLogs'), where('ownerId', '==', uid));
    const snapLogs = await getDocs(qLogs);
    dailyLogs = snapLogs.docs.map((d) => ({ docId: d.id, ...d.data() }));
    dailyLogs.sort((a, b) => (a.day || 0) - (b.day || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'dailyLogs');
  }

  return { portfolio: portfolioData, trades, dailyLogs };
}

async function commitOperationsInChunks(ops, errorPath) {
  const CHUNK_SIZE = 380;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of chunk) {
      if (op.type === 'set') {
        batch.set(op.ref, op.data);
      } else if (op.type === 'delete') {
        batch.delete(op.ref);
      }
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, errorPath);
    }
  }
}

export async function saveAccountIncremental(uid, portfolioPayload, newTrades, updatedDailyLogs) {
  const ops = [
    {
      type: 'set',
      ref: doc(db, 'portfolios', uid),
      data: portfolioPayload
    }
  ];

  for (const t of newTrades) {
    const docId = `${uid}_t_${t.seqId}`;
    ops.push({
      type: 'set',
      ref: doc(db, 'trades', docId),
      data: t
    });
  }

  for (const l of updatedDailyLogs) {
    const docId = `${uid}_d_${l.day}`;
    ops.push({
      type: 'set',
      ref: doc(db, 'dailyLogs', docId),
      data: l
    });
  }

  await commitOperationsInChunks(ops, `portfolios/${uid}`);
}

export async function replaceFullAccountInCloud(uid, portfolioPayload, allTrades, allDailyLogs) {
  const deleteOps = [];

  try {
    const snapTrades = await getDocs(query(collection(db, 'trades'), where('ownerId', '==', uid)));
    for (const d of snapTrades.docs) {
      deleteOps.push({ type: 'delete', ref: d.ref });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'trades');
  }

  try {
    const snapLogs = await getDocs(query(collection(db, 'dailyLogs'), where('ownerId', '==', uid)));
    for (const d of snapLogs.docs) {
      deleteOps.push({ type: 'delete', ref: d.ref });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'dailyLogs');
  }

  if (deleteOps.length > 0) {
    await commitOperationsInChunks(deleteOps, 'trades');
  }

  await saveAccountIncremental(uid, portfolioPayload, allTrades, allDailyLogs);
}

export async function loadEodPortfolioSummary(uid) {
  try {
    const snap = await getDoc(doc(db, 'portfolios', uid));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() };
  } catch (err) {
    console.warn('Could not load EOD portfolio summary:', err?.message || err);
    return null;
  }
}

export async function loadIntradayAccount(uid) {
  const portfolioPath = `intradayPortfolios/${uid}`;
  let portfolioData = null;
  try {
    const snap = await getDoc(doc(db, 'intradayPortfolios', uid));
    if (snap.exists()) {
      portfolioData = { id: snap.id, ...snap.data() };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, portfolioPath);
  }

  if (!portfolioData) {
    return { portfolio: null, trades: [], snapshots: [] };
  }

  let trades = [];
  try {
    const qTrades = query(collection(db, 'intradayTrades'), where('ownerId', '==', uid));
    const snapTrades = await getDocs(qTrades);
    trades = snapTrades.docs.map((d) => ({ docId: d.id, ...d.data() }));
    trades.sort((a, b) => (a.seqId || 0) - (b.seqId || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'intradayTrades');
  }

  let snapshots = [];
  try {
    const qSnaps = query(collection(db, 'intradaySnapshots'), where('ownerId', '==', uid));
    const snapDocs = await getDocs(qSnaps);
    snapshots = snapDocs.docs.map((d) => ({ docId: d.id, ...d.data() }));
    snapshots.sort((a, b) => (a.seq || 0) - (b.seq || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'intradaySnapshots');
  }

  return { portfolio: portfolioData, trades, snapshots };
}

export async function saveIntradayIncremental(uid, portfolioPayload, newTrades, newSnapshots) {
  const ops = [
    {
      type: 'set',
      ref: doc(db, 'intradayPortfolios', uid),
      data: portfolioPayload
    }
  ];

  for (const t of newTrades) {
    const docId = `${uid}_it_${t.seqId}`;
    ops.push({
      type: 'set',
      ref: doc(db, 'intradayTrades', docId),
      data: t
    });
  }

  for (const s of newSnapshots) {
    const docId = `${uid}_is_${s.seq}`;
    ops.push({
      type: 'set',
      ref: doc(db, 'intradaySnapshots', docId),
      data: s
    });
  }

  await commitOperationsInChunks(ops, `intradayPortfolios/${uid}`);
}

export async function replaceFullIntradayInCloud(uid, portfolioPayload, allTrades, allSnapshots) {
  const deleteOps = [];
  try {
    const snapTrades = await getDocs(query(collection(db, 'intradayTrades'), where('ownerId', '==', uid)));
    for (const d of snapTrades.docs) deleteOps.push({ type: 'delete', ref: d.ref });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'intradayTrades');
  }

  try {
    const snapRows = await getDocs(query(collection(db, 'intradaySnapshots'), where('ownerId', '==', uid)));
    for (const d of snapRows.docs) deleteOps.push({ type: 'delete', ref: d.ref });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'intradaySnapshots');
  }

  if (deleteOps.length > 0) {
    await commitOperationsInChunks(deleteOps, 'intradayTrades');
  }

  await saveIntradayIncremental(uid, portfolioPayload, allTrades, allSnapshots);
}

