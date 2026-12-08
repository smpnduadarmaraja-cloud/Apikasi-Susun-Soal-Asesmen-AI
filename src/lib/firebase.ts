import { initializeApp } from 'firebase/app';
import {
  browserPopupRedirectResolver,
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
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

export function isQuotaError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return msg.toLowerCase().includes('quota exceeded') || msg.includes('RESOURCE_EXHAUSTED');
}

function extractAuthErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'string') {
    return (error as { code: string }).code;
  }
  const msg = error instanceof Error ? error.message : String(error);
  const match = msg.match(/\((auth\/[a-z0-9-]+)\)/i);
  return match ? match[1].toLowerCase() : '';
}

export function formatAuthErrorCode(code: string, fallbackRaw = ''): string {
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Jendela login Google ditutup sebelum proses masuk selesai. Jika Anda tidak menutupnya secara sengaja, izinkan pop-up di browser atau buka aplikasi di tab baru lalu coba masuk kembali.';
    case 'auth/cancelled-popup-request':
      return 'Permintaan login sebelumnya dibatalkan karena ada jendela login lain yang masih terbuka. Silakan klik masuk satu kali saja.';
    case 'auth/popup-blocked':
      return 'Browser memblokir jendela login Google. Izinkan pop-up untuk situs ini melalui ikon di bilah alamat browser, atau buka aplikasi di tab baru.';
    case 'auth/unauthorized-domain':
      return 'Domain aplikasi ini belum terdaftar pada daftar domain resmi di Firebase Authentication. Hubungi pengelola sistem sekolah.';
    case 'auth/network-request-failed':
      return 'Koneksi internet terganggu saat menghubungi layanan Google. Periksa jaringan Anda lalu coba masuk kembali.';
    case 'auth/operation-not-supported-in-this-environment':
      return 'Browser membatasi penyimpanan sesi login di dalam tampilan tersemat. Silakan buka aplikasi di tab baru untuk masuk dengan akun Google.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan masuk dalam waktu singkat. Tunggu beberapa saat lalu coba kembali.';
    case 'auth/user-disabled':
      return 'Akun Google ini telah dinonaktifkan oleh administrator aplikasi.';
    case 'auth/account-exists-with-different-credential':
      return 'Email ini sudah terdaftar dengan metode masuk yang berbeda.';
    case 'auth/internal-error':
      return 'Terjadi kendala sementara pada jendela login Google. Coba klik masuk lagi atau buka aplikasi di tab baru.';
    default:
      return fallbackRaw || 'Gagal masuk dengan akun Google. Silakan coba lagi.';
  }
}

export function formatFriendlyError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const authCode = extractAuthErrorCode(error);
  if (authCode) {
    return formatAuthErrorCode(authCode, raw);
  }
  if (raw.startsWith('{') && raw.includes('operationType')) {
    try {
      const parsed = JSON.parse(raw) as FirestoreErrorInfo;
      if (parsed.error.toLowerCase().includes('quota exceeded')) {
        return 'Kuota harian database Firestore telah tercapai. Kuota akan direset esok hari (tengah malam waktu Pasifik).';
      }
      if (parsed.error.toLowerCase().includes('permission') || parsed.error.includes('PERMISSION_DENIED')) {
        return `Akses database ditolak pada "${parsed.path || '-'}". Pastikan Anda masuk dengan akun Google terverifikasi dan memiliki hak akses yang sesuai.`;
      }
      return parsed.error;
    } catch {
      return raw;
    }
  }
  return raw;
}

export async function testFirestoreConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Koneksi Firestore offline. Periksa konfigurasi Firebase.');
    }
    // Expected permission denial on non-existent test doc simply proves network reachability
  }
}

export interface SignInResult {
  status: 'success' | 'cancelled' | 'error';
  code?: string;
  message?: string;
  suggestNewTab?: boolean;
}

let pendingGoogleSignIn: Promise<SignInResult> | null = null;

export function signInWithGoogle(): Promise<SignInResult> {
  if (pendingGoogleSignIn) {
    return pendingGoogleSignIn;
  }

  // Trigger signInWithPopup synchronously inside the user click gesture
  const popupPromise = signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);

  pendingGoogleSignIn = popupPromise
    .then((): SignInResult => ({ status: 'success' }))
    .catch(async (error: unknown): Promise<SignInResult> => {
      const code = extractAuthErrorCode(error);

      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        // Brief check to absorb false-positive COOP close race when auth actually completed
        await new Promise((resolve) => setTimeout(resolve, 350));
        if (auth.currentUser) {
          return { status: 'success' };
        }
        return {
          status: 'cancelled',
          code,
          message: formatAuthErrorCode(code),
          suggestNewTab: code === 'auth/popup-closed-by-user',
        };
      }

      const raw = error instanceof Error ? error.message : String(error);
      return {
        status: 'error',
        code: code || undefined,
        message: formatAuthErrorCode(code, raw),
        suggestNewTab:
          code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment' ||
          code === 'auth/internal-error',
      };
    })
    .finally(() => {
      pendingGoogleSignIn = null;
    });

  return pendingGoogleSignIn;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function getAuthBearerHeader(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Anda belum masuk. Silakan login terlebih dahulu.');
  }
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

testFirestoreConnection();
