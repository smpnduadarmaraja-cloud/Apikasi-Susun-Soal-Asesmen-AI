import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';
import mammoth from 'mammoth';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { extractText } from 'unpdf';
import { importX509, jwtVerify, decodeProtectedHeader } from 'jose';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD =
  process.env.NODE_ENV === 'production' || process.env.npm_lifecycle_event === 'start';

// Load Firebase projectId from provisioned config
let firebaseProjectId = process.env.FIREBASE_PROJECT_ID || '';
const fbConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
if (fs.existsSync(fbConfigPath)) {
  try {
    const raw = JSON.parse(fs.readFileSync(fbConfigPath, 'utf-8'));
    if (typeof raw?.projectId === 'string' && raw.projectId) {
      firebaseProjectId = raw.projectId;
    }
  } catch {
    console.warn('Tidak dapat membaca firebase-applet-config.json');
  }
}

const ALLOWED_MODELS = new Set(['gemini-4-hydrogen', 'gemini-3.1-flash-lite']);
function resolveModel(requested: unknown): 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite' {
  if (typeof requested === 'string' && ALLOWED_MODELS.has(requested)) {
    return requested as 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';
  }
  return 'gemini-4-hydrogen';
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new HttpError(
      503,
      'Kunci API Gemini belum dikonfigurasi pada server. Silakan periksa panel Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// ---------- Firebase Auth ID Token Verification (via Google X.509 Certs) ----------
interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}
let certCache: CertCache | null = null;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache && certCache.expiresAt > now) {
    return certCache.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error(`Gagal mengambil sertifikat publik autentikasi (${resp.status})`);
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600_000;
  certCache = { certs, expiresAt: now + Math.max(ttlMs - 60_000, 60_000) };
  return certs;
}

interface AuthedRequest extends Request {
  user?: {
    uid: string;
    email: string;
    emailVerified: boolean;
  };
}

async function requireFirebaseAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Autentikasi diperlukan. Silakan masuk dengan akun Google.' });
      return;
    }
    const token = authHeader.slice(7).trim();
    if (!token || token.length > 8192) {
      res.status(401).json({ error: 'Token autentikasi tidak valid.' });
      return;
    }
    if (!firebaseProjectId) {
      res.status(500).json({ error: 'Konfigurasi proyek Firebase belum tersedia di server.' });
      return;
    }
    const header = decodeProtectedHeader(token);
    if (!header.kid || header.alg !== 'RS256') {
      res.status(401).json({ error: 'Format header token tidak valid.' });
      return;
    }
    const certs = await getFirebasePublicCerts();
    let pem = certs[header.kid];
    if (!pem) {
      certCache = null;
      const fresh = await getFirebasePublicCerts();
      pem = fresh[header.kid];
    }
    if (!pem) {
      res.status(401).json({ error: 'Sertifikat token tidak dikenali. Silakan masuk ulang.' });
      return;
    }
    const publicKey = await importX509(pem, 'RS256');
    const { payload } = await jwtVerify(token, publicKey, {
      audience: firebaseProjectId,
      issuer: `https://securetoken.google.com/${firebaseProjectId}`,
    });
    const uid = typeof payload.sub === 'string' ? payload.sub : '';
    const email = typeof payload.email === 'string' ? payload.email : '';
    const emailVerified = payload.email_verified === true;
    if (!uid || !emailVerified) {
      res.status(403).json({ error: 'Akun Google harus terverifikasi untuk mengakses layanan AI.' });
      return;
    }
    req.user = { uid, email, emailVerified };
    next();
  } catch (err) {
    console.error('Verifikasi token gagal:', err instanceof Error ? err.message : err);
    res.status(401).json({ error: 'Sesi login telah berakhir atau tidak valid. Silakan masuk ulang.' });
  }
}

type GeminiModelId = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

const FALLBACK_MODEL: Record<GeminiModelId, GeminiModelId> = {
  'gemini-4-hydrogen': 'gemini-3.1-flash-lite',
  'gemini-3.1-flash-lite': 'gemini-4-hydrogen',
};

function isRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status =
    err && typeof err === 'object' && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 0;
  return (
    status === 429 ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.toLowerCase().includes('rate limit') ||
    msg.toLowerCase().includes('quota')
  );
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status =
    err && typeof err === 'object' && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 0;
  return (
    status === 503 ||
    status === 502 ||
    status === 504 ||
    msg.includes('503') ||
    msg.includes('502') ||
    msg.includes('504') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('DEADLINE_EXCEEDED') ||
    msg.includes('overloaded') ||
    msg.includes('fetch failed') ||
    msg.includes('ECONNRESET')
  );
}

function parseRetryDelayMs(err: unknown): number | null {
  const msg = err instanceof Error ? err.message : String(err);
  // Match patterns like "retry in 18.4s", "retryDelay":"20s", "retryDelay": "15.2s"
  const secMatch =
    msg.match(/retry(?:\s+in|Delay["']?\s*[:=]\s*["']?)(\d+(?:\.\d+)?)\s*s/i) ||
    msg.match(/after\s+(\d+(?:\.\d+)?)\s*seconds?/i);
  if (secMatch) {
    const ms = Math.ceil(Number(secMatch[1]) * 1000);
    if (Number.isFinite(ms) && ms > 0) {
      return Math.min(Math.max(ms, 2_000), 45_000);
    }
  }
  return null;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// ---------- In-Process AI Request Queue & Cooldown Gate ----------
// Serializes bursts from concurrent teachers and enforces gentle spacing to avoid 429 storms.
const MAX_CONCURRENT_AI = 1;
const MIN_AI_SPACING_MS = 1_600;
const MAX_AI_QUEUE_LEN = 25;

interface QueueEntry {
  run: () => Promise<void>;
  reject: (err: unknown) => void;
  isAborted?: () => boolean;
}

const aiQueue: QueueEntry[] = [];
let activeAiWorkers = 0;
let lastAiDispatchAt = 0;
const modelCooldownUntil: Record<GeminiModelId, number> = {
  'gemini-4-hydrogen': 0,
  'gemini-3.1-flash-lite': 0,
};

function drainAiQueue(): void {
  while (activeAiWorkers < MAX_CONCURRENT_AI && aiQueue.length > 0) {
    const entry = aiQueue.shift()!;
    if (entry.isAborted?.()) {
      entry.reject(new HttpError(499, 'Permintaan dibatalkan oleh pengguna.'));
      continue;
    }
    activeAiWorkers++;
    (async () => {
      try {
        const waitSpacing = Math.max(0, lastAiDispatchAt + MIN_AI_SPACING_MS - Date.now());
        if (waitSpacing > 0) {
          await sleep(waitSpacing);
        }
        if (entry.isAborted?.()) {
          entry.reject(new HttpError(499, 'Permintaan dibatalkan oleh pengguna.'));
          return;
        }
        lastAiDispatchAt = Date.now();
        await entry.run();
      } finally {
        activeAiWorkers--;
        drainAiQueue();
      }
    })();
  }
}

function enqueueAiSlot<T>(task: () => Promise<T>, isAborted?: () => boolean): Promise<T> {
  if (aiQueue.length >= MAX_AI_QUEUE_LEN) {
    return Promise.reject(
      new HttpError(
        429,
        'Antrean layanan AI sekolah sedang penuh karena banyak permintaan bersamaan. Mohon tunggu 30 detik lalu coba lagi.'
      )
    );
  }
  return new Promise<T>((resolve, reject) => {
    aiQueue.push({
      isAborted,
      reject,
      run: async () => {
        try {
          resolve(await task());
        } catch (err) {
          reject(err);
        }
      },
    });
    drainAiQueue();
  });
}

function watchResponseAbort(res: Response): () => boolean {
  let aborted = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      aborted = true;
    }
  });
  return () => aborted;
}

function formatGeminiError(err: unknown): { status: number; message: string; retryAfterSec?: number } {
  if (err instanceof HttpError) {
    return {
      status: err.status,
      message: err.message,
      retryAfterSec: err.status === 429 ? 20 : undefined,
    };
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    return {
      status: 403,
      message:
        'Akses API Gemini ditolak atau API key tidak valid. Periksa pengaturan di panel Settings > Secrets.',
    };
  }
  if (isRateLimitError(err)) {
    const parsedMs = parseRetryDelayMs(err);
    const retrySec = parsedMs ? Math.max(10, Math.ceil(parsedMs / 1000)) : 20;
    return {
      status: 429,
      retryAfterSec: retrySec,
      message: `Kuota permintaan AI sementara penuh setelah antrean & percobaan ulang otomatis. Mohon tunggu sekitar ${retrySec} detik lalu coba lagi.`,
    };
  }
  if (msg.includes('NOT_FOUND') || msg.includes('404')) {
    return {
      status: 404,
      message: 'Model AI yang dipilih tidak tersedia saat ini. Gunakan model utama di menu Pengaturan.',
    };
  }
  if (isTransientError(err)) {
    return {
      status: 503,
      retryAfterSec: 12,
      message: 'Layanan AI sedang sibuk sementara. Mohon tunggu beberapa detik lalu coba lagi.',
    };
  }
  return {
    status: 500,
    message: `Gagal memproses permintaan AI: ${msg.slice(0, 260)}`,
  };
}

function sendGeminiError(res: Response, err: unknown): void {
  if (res.writableEnded) return;
  const f = formatGeminiError(err);
  if (f.status === 499) return;
  if (f.retryAfterSec) {
    res.setHeader('Retry-After', String(f.retryAfterSec));
  }
  res.status(f.status).json({ error: f.message, retryAfterSec: f.retryAfterSec });
}

async function callGeminiQueued<T>(
  preferredModel: GeminiModelId,
  invoke: (modelId: GeminiModelId) => Promise<T>,
  isAborted?: () => boolean
): Promise<{ result: T; modelUsed: GeminiModelId; usedFallback: boolean }> {
  const MAX_TOTAL_WAIT_MS = 52_000;
  const startedAt = Date.now();
  const secondaryModel = FALLBACK_MODEL[preferredModel];

  // If preferred model is actively rate-limited (>2s left) and secondary is ready, switch immediately
  const now = Date.now();
  const initialModel: GeminiModelId =
    modelCooldownUntil[preferredModel] > now + 2_000 && modelCooldownUntil[secondaryModel] <= now
      ? secondaryModel
      : preferredModel;

  // Plan: try initial -> if 429/503 switch to alternate -> then retry alternating with backoff
  const candidateSequence: GeminiModelId[] = [
    initialModel,
    initialModel === preferredModel ? secondaryModel : preferredModel,
    'gemini-3.1-flash-lite',
    preferredModel,
  ];

  let lastErr: unknown;
  for (let i = 0; i < candidateSequence.length; i++) {
    if (isAborted?.()) {
      throw new HttpError(499, 'Permintaan dibatalkan oleh pengguna.');
    }

    const activeModel = candidateSequence[i];
    const cooldownWait = Math.max(0, modelCooldownUntil[activeModel] - Date.now());
    const elapsed = Date.now() - startedAt;

    if (cooldownWait > 0) {
      // If another attempt remains on a model with shorter cooldown, skip ahead first
      const altModel = FALLBACK_MODEL[activeModel];
      if (i < candidateSequence.length - 1 && modelCooldownUntil[altModel] <= Date.now()) {
        continue;
      }
      if (elapsed + cooldownWait > MAX_TOTAL_WAIT_MS) {
        if (lastErr) throw lastErr;
        const waitCap = Math.max(0, MAX_TOTAL_WAIT_MS - elapsed);
        if (waitCap > 1_000) await sleep(waitCap);
      } else {
        await sleep(cooldownWait + Math.floor(Math.random() * 500));
      }
    }

    try {
      const result = await enqueueAiSlot(() => invoke(activeModel), isAborted);
      return {
        result,
        modelUsed: activeModel,
        usedFallback: activeModel !== preferredModel,
      };
    } catch (err) {
      lastErr = err;
      if (err instanceof HttpError && err.status === 499) {
        throw err;
      }

      const rateLimited = isRateLimitError(err);
      const transient = isTransientError(err);
      if (!rateLimited && !transient) {
        throw err;
      }

      const hintMs = parseRetryDelayMs(err);
      const backoffMs = hintMs ?? Math.min(2_800 * Math.pow(2, i), 16_000);
      if (rateLimited) {
        modelCooldownUntil[activeModel] = Math.max(
          modelCooldownUntil[activeModel],
          Date.now() + backoffMs
        );
      }

      const nextModel = candidateSequence[i + 1];
      if (!nextModel) {
        throw err;
      }

      // If switching to a fresh, non-cooled-down fallback model, only pause briefly
      if (nextModel !== activeModel && modelCooldownUntil[nextModel] <= Date.now()) {
        await sleep(650 + Math.floor(Math.random() * 350));
      } else {
        const remainingBudget = MAX_TOTAL_WAIT_MS - (Date.now() - startedAt);
        const pauseMs = Math.min(backoffMs + Math.floor(Math.random() * 600), remainingBudget);
        if (pauseMs <= 500) {
          throw err;
        }
        await sleep(pauseMs);
      }
    }
  }

  throw lastErr;
}

function safeJsonParse<T>(raw: string | undefined, fallbackMsg: string): T {
  const cleaned = (raw ?? '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  if (!cleaned) {
    throw new HttpError(502, fallbackMsg);
  }
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Attempt extracting outermost JSON object/array
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new HttpError(502, fallbackMsg);
  }
}

// ---------- Document Extraction Helpers ----------
const MAX_TEXT_CHARS = 140_000; // safely fits Firestore < 1MB doc constraint

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

async function extractPptxText(buffer: Buffer): Promise<{ text: string; slides: number }> {
  const zip = await JSZip.loadAsync(buffer);
  const slideEntries = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)/i)?.[1] || 0);
      const nb = Number(b.match(/slide(\d+)/i)?.[1] || 0);
      return na - nb;
    });

  if (slideEntries.length === 0) {
    throw new Error('Tidak ditemukan slide yang dapat dibaca pada file PowerPoint (.pptx).');
  }

  const parts: string[] = [];
  for (let i = 0; i < slideEntries.length; i++) {
    const xml = await zip.files[slideEntries[i]].async('text');
    // Extract paragraph blocks <a:p> ... <a:t>text</a:t>
    const paragraphs: string[] = [];
    const pMatches = xml.match(/<a:p\b[^>]*>[\s\S]*?<\/a:p>/g) || [];
    for (const p of pMatches) {
      const tMatches = p.match(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g) || [];
      const line = tMatches
        .map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, '')))
        .join('')
        .trim();
      if (line) paragraphs.push(line);
    }
    if (paragraphs.length > 0) {
      parts.push(`--- Slide ${i + 1} ---\n${paragraphs.join('\n')}`);
    }
  }
  return { text: parts.join('\n\n'), slides: slideEntries.length };
}

async function extractXlsxText(buffer: Buffer): Promise<{ text: string; sheets: number }> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  const sections: string[] = [];
  workbook.eachSheet((sheet) => {
    const rows: string[] = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      const vals = (row.values as unknown[]).slice(1).map((cell) => {
        if (cell === null || cell === undefined) return '';
        if (typeof cell === 'object') {
          const obj = cell as { text?: string; result?: unknown; richText?: { text: string }[] };
          if (obj.richText) return obj.richText.map((r) => r.text).join('');
          if (obj.text) return obj.text;
          if (obj.result !== undefined) return String(obj.result);
          return '';
        }
        return String(cell);
      });
      const line = vals.map((v) => v.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' | ');
      if (line) rows.push(line);
    });
    if (rows.length > 0) {
      sections.push(`=== Sheet: ${sheet.name} ===\n${rows.join('\n')}`);
    }
  });
  return { text: sections.join('\n\n'), sheets: workbook.worksheets.length };
}

async function runGeminiOcr(
  buffer: Buffer,
  mimeType: string,
  fileName: string,
  modelId: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite'
): Promise<string> {
  const ai = getGeminiClient();
  const base64 = buffer.toString('base64');
  const { result: response } = await callGeminiQueued(modelId, (activeModel) =>
    ai.models.generateContent({
      model: activeModel,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64,
            },
          },
          {
            text: `Lakukan OCR dan ekstraksi teks lengkap secara akurat dari dokumen pembelajaran berikut ("${fileName}").
Pertahankan struktur judul, subjudul, poin, nomor, rumus matematika, dan tabel (format tabel dengan pemisah |).
Jangan menambahkan opini, komentar, atau materi yang tidak ada di dalam dokumen. Jika ada diagram/gambar penting, jelaskan secara singkat isi labelnya dalam tanda [Gambar: ...]. Keluarkan hanya hasil teks yang terekstrak dalam bahasa aslinya.`,
          },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    })
  );
  return (response.text ?? '').trim();
}

const ALLOWED_EXTENSIONS = new Set([
  '.docx',
  '.pdf',
  '.xlsx',
  '.pptx',
  '.txt',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15 MB per file
    files: 10,
  },
});

function truncateText(text: string): { text: string; truncated: boolean } {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\u0000/g, '').trim();
  if (normalized.length > MAX_TEXT_CHARS) {
    return {
      text: normalized.slice(0, MAX_TEXT_CHARS) + '\n\n[Catatan: Sebagian teks akhir dipotong karena melebihi batas penyimpanan dokumen.]',
      truncated: true,
    };
  }
  return { text: normalized, truncated: false };
}

function compactWhitespace(input: string): string {
  return input
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function buildSourceContext(
  sources: { fileName: string; extractedText: string }[],
  maxTotalChars = 60_000
): string {
  if (!Array.isArray(sources) || sources.length === 0) return '';
  const cleaned = sources.map((s, idx) => ({
    name: String(s.fileName || `Dokumen_${idx + 1}`).slice(0, 180),
    body: compactWhitespace(String(s.extractedText || '')),
  }));

  // Redistribute unused character budget from short docs (e.g., ATP) to longer modules
  const budgets = new Array<number>(cleaned.length).fill(0);
  let remaining = maxTotalChars;
  const unresolved = cleaned.map((_, i) => i);
  while (unresolved.length > 0) {
    const share = Math.floor(remaining / unresolved.length);
    const nextUnresolved: number[] = [];
    let consumed = 0;
    for (const idx of unresolved) {
      if (cleaned[idx].body.length <= share) {
        budgets[idx] = cleaned[idx].body.length;
        consumed += cleaned[idx].body.length;
      } else {
        nextUnresolved.push(idx);
      }
    }
    remaining -= consumed;
    if (nextUnresolved.length === unresolved.length) {
      for (const idx of nextUnresolved) {
        budgets[idx] = Math.max(1_200, Math.floor(remaining / nextUnresolved.length));
      }
      break;
    }
    unresolved.length = 0;
    unresolved.push(...nextUnresolved);
  }

  return cleaned
    .map((docItem, idx) => {
      const limit = budgets[idx];
      const snippet =
        docItem.body.length > limit
          ? docItem.body.slice(0, limit) + '\n[...teks diringkas untuk hemat kuota AI...]'
          : docItem.body;
      return `[[SUMBER ${idx + 1}: ${docItem.name}]]\n${snippet}\n[[AKHIR SUMBER ${idx + 1}]]`;
    })
    .join('\n\n');
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  // Ensure at least one item moved when length >= 2
  if (copy.length >= 2 && copy.every((v, i) => v === arr[i])) {
    [copy[0], copy[1]] = [copy[1], copy[0]];
  }
  return copy;
}

// ---------- Express App ----------
async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      school: 'SMP Negeri 2 Darmaraja',
      models: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
    });
  });

  // 1. Upload & parse documents (+ Gemini OCR for images & scanned PDFs)
  app.post(
    '/api/parse-document',
    requireFirebaseAuth,
    (req: AuthedRequest, res: Response, next: NextFunction) => {
      upload.array('files', 10)(req, res, (err) => {
        if (err) {
          if (err instanceof multer.MulterError) {
            if (err.code === 'LIMIT_FILE_SIZE') {
              res.status(400).json({ error: 'Ukuran file melebihi batas maksimal 15 MB per file.' });
              return;
            }
            if (err.code === 'LIMIT_FILE_COUNT') {
              res.status(400).json({ error: 'Maksimal 10 file dapat diunggah sekaligus.' });
              return;
            }
          }
          res.status(400).json({ error: `Gagal mengunggah file: ${err.message}` });
          return;
        }
        next();
      });
    },
    async (req: AuthedRequest, res: Response) => {
      const files = (req.files as Express.Multer.File[]) || [];
      if (files.length === 0) {
        res.status(400).json({ error: 'Tidak ada file yang dikirim.' });
        return;
      }
      const forceOcr = req.body?.forceOcr === 'true';
      const modelId = resolveModel(req.body?.model);

      const results = [];
      for (const file of files) {
        const safeName = path.basename(file.originalname || 'dokumen').slice(0, 180);
        const ext = path.extname(safeName).toLowerCase();
        if (!ALLOWED_EXTENSIONS.has(ext)) {
          results.push({
            fileName: safeName,
            fileSize: file.size,
            fileType: ext.replace('.', '').toUpperCase() || 'UNKNOWN',
            mimeType: file.mimetype || 'application/octet-stream',
            extractionMethod: 'txt',
            status: 'error',
            errorMessage: `Format "${ext || 'tanpa ekstensi'}" tidak didukung. Gunakan .docx, .pdf, .xlsx, .pptx, .txt, atau gambar (.png/.jpg/.webp).`,
            extractedText: '',
            charCount: 0,
            pageOrSlideCount: 0,
          });
          continue;
        }

        try {
          let rawText = '';
          let pageOrSlideCount = 1;
          let extractionMethod: 'docx' | 'pdf' | 'xlsx' | 'pptx' | 'txt' | 'ocr_gemini' = 'txt';

          if (ext === '.txt') {
            rawText = file.buffer.toString('utf-8');
            extractionMethod = 'txt';
            pageOrSlideCount = Math.max(1, Math.ceil(rawText.length / 2500));
          } else if (ext === '.docx') {
            const parsed = await mammoth.extractRawText({ buffer: file.buffer });
            rawText = parsed.value || '';
            extractionMethod = 'docx';
            pageOrSlideCount = Math.max(1, Math.ceil(rawText.length / 2500));
          } else if (ext === '.xlsx') {
            const parsed = await extractXlsxText(file.buffer);
            rawText = parsed.text;
            pageOrSlideCount = parsed.sheets;
            extractionMethod = 'xlsx';
          } else if (ext === '.pptx') {
            const parsed = await extractPptxText(file.buffer);
            rawText = parsed.text;
            pageOrSlideCount = parsed.slides;
            extractionMethod = 'pptx';
          } else if (ext === '.pdf') {
            if (!forceOcr) {
              try {
                const uint8 = new Uint8Array(file.buffer);
                const parsed = await extractText(uint8, { mergePages: true });
                rawText = typeof parsed.text === 'string' ? parsed.text.trim() : '';
                pageOrSlideCount = parsed.totalPages || 1;
                extractionMethod = 'pdf';
              } catch {
                rawText = '';
              }
            }
            // If PDF is scanned (very little text) or forceOcr requested, run real Gemini OCR
            if (forceOcr || rawText.replace(/\s+/g, '').length < 40) {
              if (file.size > 12 * 1024 * 1024) {
                throw new Error(
                  'PDF hasil pemindaian terlalu besar untuk OCR otomatis (maksimal 12 MB). Kompres atau bagi per bab.'
                );
              }
              rawText = await runGeminiOcr(file.buffer, 'application/pdf', safeName, modelId);
              extractionMethod = 'ocr_gemini';
            }
          } else {
            // Image OCR (.png, .jpg, .jpeg, .webp)
            const mimeMap: Record<string, string> = {
              '.png': 'image/png',
              '.jpg': 'image/jpeg',
              '.jpeg': 'image/jpeg',
              '.webp': 'image/webp',
            };
            const mime = mimeMap[ext] || file.mimetype || 'image/jpeg';
            rawText = await runGeminiOcr(file.buffer, mime, safeName, modelId);
            extractionMethod = 'ocr_gemini';
            pageOrSlideCount = 1;
          }

          const { text } = truncateText(rawText);
          if (text.replace(/\s+/g, '').length < 10) {
            throw new Error(
              'Dokumen berhasil dibuka tetapi tidak ditemukan teks yang terbaca. Pastikan file tidak kosong, tidak terenkripsi password, atau aktifkan mode OCR.'
            );
          }

          results.push({
            fileName: safeName,
            fileSize: file.size,
            fileType: ext.replace('.', '').toUpperCase(),
            mimeType: file.mimetype || 'application/octet-stream',
            extractionMethod,
            status: 'success',
            errorMessage: '',
            extractedText: text,
            charCount: text.length,
            pageOrSlideCount,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Gagal membaca dokumen.';
          results.push({
            fileName: safeName,
            fileSize: file.size,
            fileType: ext.replace('.', '').toUpperCase(),
            mimeType: file.mimetype || 'application/octet-stream',
            extractionMethod: ext === '.pdf' ? 'pdf' : 'txt',
            status: 'error',
            errorMessage: msg.slice(0, 350),
            extractedText: '',
            charCount: 0,
            pageOrSlideCount: 0,
          });
        }
      }

      res.json({ files: results });
    }
  );

  // 2. Analyze source materials with AI
  app.post('/api/ai/analyze-sources', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { sources, identity, model } = req.body || {};
      if (!Array.isArray(sources) || sources.length === 0) {
        res.status(400).json({ error: 'Minimal satu sumber materi yang berhasil dibaca wajib dipilih.' });
        return;
      }
      const validSources = sources.filter(
        (s: { extractedText?: string }) => typeof s?.extractedText === 'string' && s.extractedText.trim().length >= 15
      );
      if (validSources.length === 0) {
        res.status(400).json({ error: 'Tidak ada teks materi yang valid untuk dianalisis.' });
        return;
      }

      const modelId = resolveModel(model);
      const ai = getGeminiClient();
      const context = buildSourceContext(validSources, 60_000);
      const isAborted = watchResponseAbort(res);

      const prompt = `Anda adalah ahli kurikulum SMP dan evaluator asesmen Kurikulum Merdeka di SMP Negeri 2 Darmaraja.
Analisislah SELURUH dokumen sumber berikut secara teliti untuk mata pelajaran ${identity?.subject || '-'}, Kelas ${identity?.grade || '-'}, Semester ${identity?.semester || '-'}, Tahun Ajaran ${identity?.academicYear || '-'}, Jenis Asesmen: ${identity?.fullDocumentTitle || 'Asesmen Sumatif'}.

ATURAN WAJIB:
1. HANYA gunakan isi yang benar-benar terdapat dalam dokumen sumber yang diunggah. JANGAN mengarang fakta, ATP, atau konsep di luar dokumen.
2. Identifikasi ATP, tujuan pembelajaran, lingkup materi, konsep penting, indikator pembelajaran, dan kompetensi target.
3. Kelompokkan materi berdasarkan topik dan sebutkan nama dokumen sumbernya.
4. Identifikasi keterkaitan antardokumen (jika lebih dari 1 dokumen; jika hanya 1 dokumen, beri array kosong).
5. Deteksi materi yang sama atau berulang.
6. Jika terdapat informasi yang kurang (misalnya belum ada ATP/TP eksplisit, materi terlalu singkat untuk jumlah soal ${identity?.targetQuestionCount || 25}) atau ada pertentangan antardokumen, laporkan secara jujur pada "peringatanKekurangan".
7. Gunakan bahasa Indonesia yang baku, akademik, jelas, dan ringkas.

DOKUMEN SUMBER:
${context}`;

      const {
        result: response,
        modelUsed,
        usedFallback,
      } = await callGeminiQueued(
        modelId,
        (activeModel) =>
          ai.models.generateContent({
            model: activeModel,
            contents: prompt,
            config: {
              systemInstruction:
                'Anda adalah pakar kurikulum dan evaluasi pendidikan SMP Indonesia. Kembalikan JSON valid sesuai skema tanpa teks di luar JSON.',
              responseMimeType: 'application/json',
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                ringkasanUmum: { type: Type.STRING },
                atp: { type: Type.ARRAY, items: { type: Type.STRING } },
                tujuanPembelajaran: { type: Type.ARRAY, items: { type: Type.STRING } },
                lingkupMateri: { type: Type.ARRAY, items: { type: Type.STRING } },
                konsepPenting: { type: Type.ARRAY, items: { type: Type.STRING } },
                indikatorPembelajaran: { type: Type.ARRAY, items: { type: Type.STRING } },
                kompetensiTarget: { type: Type.ARRAY, items: { type: Type.STRING } },
                kelompokTopik: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      topik: { type: Type.STRING },
                      ringkasan: { type: Type.STRING },
                      subtopik: { type: Type.ARRAY, items: { type: Type.STRING } },
                      sumberDokumen: { type: Type.ARRAY, items: { type: Type.STRING } },
                    },
                  },
                },
                keterkaitanDokumen: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      dokumenA: { type: Type.STRING },
                      dokumenB: { type: Type.STRING },
                      keterkaitan: { type: Type.STRING },
                    },
                  },
                },
                materiBerulang: { type: Type.ARRAY, items: { type: Type.STRING } },
                peringatanKekurangan: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      tipe: { type: Type.STRING },
                      pesan: { type: Type.STRING },
                      sumberTerkait: { type: Type.STRING },
                    },
                  },
                },
              },
            },
          },
        }),
        isAborted
      );

      const parsed = safeJsonParse<Record<string, unknown>>(
        response.text,
        'AI mengembalikan format analisis yang tidak dapat dibaca. Silakan coba lagi.'
      );

      res.json({
        usedFallback,
        modelUsed,
        analysis: {
          analyzedAt: new Date().toISOString(),
          modelUsed,
          ringkasanUmum: String(parsed.ringkasanUmum || ''),
          atp: Array.isArray(parsed.atp) ? parsed.atp.map(String) : [],
          tujuanPembelajaran: Array.isArray(parsed.tujuanPembelajaran)
            ? parsed.tujuanPembelajaran.map(String)
            : [],
          lingkupMateri: Array.isArray(parsed.lingkupMateri) ? parsed.lingkupMateri.map(String) : [],
          konsepPenting: Array.isArray(parsed.konsepPenting) ? parsed.konsepPenting.map(String) : [],
          indikatorPembelajaran: Array.isArray(parsed.indikatorPembelajaran)
            ? parsed.indikatorPembelajaran.map(String)
            : [],
          kompetensiTarget: Array.isArray(parsed.kompetensiTarget)
            ? parsed.kompetensiTarget.map(String)
            : [],
          kelompokTopik: Array.isArray(parsed.kelompokTopik) ? parsed.kelompokTopik : [],
          keterkaitanDokumen: Array.isArray(parsed.keterkaitanDokumen)
            ? parsed.keterkaitanDokumen
            : [],
          materiBerulang: Array.isArray(parsed.materiBerulang)
            ? parsed.materiBerulang.map(String)
            : [],
          peringatanKekurangan: Array.isArray(parsed.peringatanKekurangan)
            ? parsed.peringatanKekurangan.map((w: Record<string, unknown>) => ({
                tipe:
                  w?.tipe === 'pertentangan' || w?.tipe === 'duplikasi' ? w.tipe : 'kekurangan',
                pesan: String(w?.pesan || ''),
                sumberTerkait: String(w?.sumberTerkait || 'Semua dokumen'),
              }))
            : [],
        },
      });
    } catch (err) {
      sendGeminiError(res, err);
    }
  });

  // 3. AI Recommended Composition (Mode Otomatis)
  app.post(
    '/api/ai/recommend-composition',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      try {
        const { identity, targetTotalQuestions, analysisSummary, model } = req.body || {};
        const total = Math.max(6, Math.min(60, Number(targetTotalQuestions) || 25));
        const modelId = resolveModel(model);
        const ai = getGeminiClient();
        const isAborted = watchResponseAbort(res);

        const {
          result: response,
          modelUsed,
          usedFallback,
        } = await callGeminiQueued(
          modelId,
          (activeModel) =>
            ai.models.generateContent({
              model: activeModel,
              contents: `Rekomendasikan distribusi jumlah soal dan bobot nilai yang seimbang (total skor WAJIB tepat 100, total jumlah soal WAJIB tepat ${total}) untuk 6 bentuk soal asesmen sumatif SMP:
- PG (Pilihan Ganda)
- PGK (Pilihan Ganda Kompleks)
- BS (Benar-Salah)
- MENJODOHKAN (Menjodohkan)
- ISIAN (Isian Singkat)
- URAIAN (Uraian)

Mata Pelajaran: ${identity?.subject || 'Umum'}
Kelas: ${identity?.grade || 'VIII'}
Alokasi Waktu: ${identity?.timeAllocation || '90 Menit'}
Jenis Asesmen: ${identity?.fullDocumentTitle || 'Asesmen Sumatif'}
Ringkasan Materi: ${String(analysisSummary || 'Sesuai ATP SMP').slice(0, 1200)}

Pastikan setiap 6 bentuk soal minimal mendapat 1 soal, dan total (count * weightPerQuestion) untuk seluruh jenis berjumlah tepat 100. Gunakan angka bulat atau desimal maks 1 angka di belakang koma (lebih baik bilangan bulat).`,
            config: {
              responseMimeType: 'application/json',
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  alasan: { type: Type.STRING },
                  distribusi: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        type: { type: Type.STRING },
                        count: { type: Type.INTEGER },
                        weightPerQuestion: { type: Type.NUMBER },
                      },
                    },
                  },
                },
              },
            },
          }),
          isAborted
        );

        const parsed = safeJsonParse<{
          alasan?: string;
          distribusi?: { type: string; count: number; weightPerQuestion: number }[];
        }>(response.text, 'Gagal membaca rekomendasi komposisi dari AI.');

        res.json({ ...parsed, modelUsed, usedFallback });
      } catch (err) {
        sendGeminiError(res, err);
      }
    }
  );

  // 4. Generate Questions for a specific QuestionType batch (called sequentially per type by client for reliable progress & zero truncation!)
  app.post(
    '/api/ai/generate-questions',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      try {
        const {
          questionType,
          count,
          weightPerQuestion,
          pgOptionCount = 4,
          pgkVariant = 'pernyataan_benar',
          matchingPairCount = 4,
          identity,
          sources,
          analysis,
          quality,
          existingQuestionTexts = [],
          model,
        } = req.body || {};

        const validTypes = new Set(['PG', 'PGK', 'BS', 'MENJODOHKAN', 'ISIAN', 'URAIAN']);
        if (!validTypes.has(questionType)) {
          res.status(400).json({ error: 'Jenis soal tidak valid.' });
          return;
        }
        const qty = Math.max(1, Math.min(25, Number(count) || 1));
        if (!Array.isArray(sources) || sources.length === 0) {
          res.status(400).json({ error: 'Unggah dan pilih minimal satu sumber materi terlebih dahulu.' });
          return;
        }

        const modelId = resolveModel(model);
        const ai = getGeminiClient();
        const contextBudget = analysis ? 42_000 : 52_000;
        const context = buildSourceContext(sources, contextBudget);
        const isAborted = watchResponseAbort(res);
        const optionLetters = pgOptionCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];

        const typeRules: Record<string, string> = {
          PG: `Bentuk: PILIHAN GANDA (PG).
- Sediakan tepat ${optionLetters.length} pilihan jawaban (${optionLetters.join(', ')}) pada array "options" (key + text).
- Isi "correctAnswer" dengan SATU huruf kunci jawaban yang paling benar (${optionLetters.join('/')}).
- Pastikan pengecoh logis, homogen, relevan, dan HANYA ada satu jawaban benar.`,
          PGK: `Bentuk: PILIHAN GANDA KOMPLEKS (PGK), variasi model: ${pgkVariant}.
- Sediakan 4 atau 5 pilihan pernyataan/jawaban pada array "options" (key: A, B, C, D${pgOptionCount === 5 ? ', E' : ''}).
- Isi "correctAnswers" dengan ARRAY berisi 2 atau 3 huruf kunci jawaban yang benar (WAJIB lebih dari satu!).
- Tuliskan petunjuk eksplisit di akhir "questionText" (misal: "Pilih semua pernyataan yang benar!").`,
          BS: `Bentuk: BENAR-SALAH (B-S).
- "questionText" berupa SATU pernyataan deklaratif yang jelas, tegas, dan tidak bermakna ganda.
- Isi "bsAnswer" dengan tepat "Benar" atau "Salah". Seimbangkan proporsi Benar dan Salah.`,
          MENJODOHKAN: `Bentuk: MENJODOHKAN.
- Setiap 1 nomor soal menjodohkan memuat tepat ${matchingPairCount} pasangan informasi!
- "matchingLeft": array ${matchingPairCount} item { id: "1", text: "..." } (pernyataan/istilah/pertanyaan).
- "matchingRight": array ${matchingPairCount} item { id: "A", text: "..." } (pasangan jawaban yang benar, nanti akan diacak urutannya).
- "matchingKeys": array ${matchingPairCount} objek { leftId: "1", rightId: "A" } menunjukkan pasangan kunci yang tepat.`,
          ISIAN: `Bentuk: ISIAN SINGKAT.
- "questionText" membutuhkan jawaban singkat, tepat, spesifik (1-3 kata atau angka/istilah baku). Gunakan "....." jika relevan.
- Isi "shortAnswerKey" dengan jawaban utama paling tepat.
- Isi "shortAnswerAlternatives" dengan array 0-3 variasi jawaban benar yang setara/diterima.`,
          URAIAN: `Bentuk: URAIAN (bobot ${weightPerQuestion} poin per soal).
- Pertanyaan mengukur kemampuan menjelaskan, menganalisis, menerapkan, mengevaluasi, atau mencipta.
- Isi "essayIdealAnswer" dengan jawaban ideal yang lengkap dan runtut.
- Isi "essayRubric" dengan array 2-4 kriteria penilaian { kriteria, skorMaksimal, deskriptor } di mana jumlah semua skorMaksimal sama dengan ${weightPerQuestion}.`,
        };

        const existingNote =
          Array.isArray(existingQuestionTexts) && existingQuestionTexts.length > 0
            ? `\nSOAL YANG SUDAH ADA (DILARANG membuat soal yang sama atau mirip maknanya):\n${existingQuestionTexts
                .slice(-40)
                .map((t: string, i: number) => `${i + 1}. ${String(t).slice(0, 140)}`)
                .join('\n')}`
            : '';

        const analysisBrief = analysis
          ? `\nRINGKASAN ANALISIS ATP & MATERI:\n- Tujuan Pembelajaran: ${(analysis.tujuanPembelajaran || []).slice(0, 12).join('; ')}\n- Lingkup Materi: ${(analysis.lingkupMateri || []).slice(0, 12).join('; ')}\n- Indikator: ${(analysis.indikatorPembelajaran || []).slice(0, 15).join('; ')}`
          : '';

        const diffCfg = quality?.difficultyPercent || { Mudah: 30, Sedang: 50, Sulit: 20 };
        const cogCfg = quality?.cognitivePercent || { C1: 10, C2: 20, C3: 30, C4: 25, C5: 10, C6: 5 };
        const chars = Array.isArray(quality?.characteristics) ? quality.characteristics.join(', ') : 'pemahaman_konsep';

        const prompt = `Susunlah TEPAT ${qty} butir soal asesmen sumatif berkualitas tinggi untuk SMP Negeri 2 Darmaraja.

IDENTITAS ASESMEN:
- Mata Pelajaran: ${identity?.subject || '-'}
- Kelas / Semester: ${identity?.grade || 'VIII'} / ${identity?.semester || 'Ganjil'}
- Kurikulum: ${identity?.curriculum || 'Kurikulum Merdeka'}
- Jenis Asesmen: ${identity?.fullDocumentTitle || 'Asesmen Sumatif'}

SPESIFIKASI BENTUK SOAL:
${typeRules[questionType]}

TARGET KUALITAS & PROPORSI:
- Proporsi Kesulitan: Mudah ${diffCfg.Mudah}%, Sedang ${diffCfg.Sedang}%, Sulit ${diffCfg.Sulit}%
- Proporsi Level Kognitif (Taksonomi Bloom Revisi): C1 ${cogCfg.C1}%, C2 ${cogCfg.C2}%, C3 ${cogCfg.C3}%, C4 ${cogCfg.C4}%, C5 ${cogCfg.C5}%, C6 ${cogCfg.C6}%
- Karakteristik yang diharapkan: ${chars}

ATURAN KETAT PENYUSUNAN:
1. WAJIB bersumber dari DOKUMEN SUMBER di bawah ini. JANGAN mengarang konsep/fakta di luar sumber!
2. Gunakan bahasa Indonesia yang baku, komunikatif, dan sesuai perkembangan kognitif siswa SMP kelas ${identity?.grade || 'VIII'}.
3. Sertakan "stimulus" (teks pendek, kasus, data tabel teks) HANYA jika relevan dan memperkaya soal; jika tidak diperlukan, isi string kosong "".
4. Setiap soal WAJIB memiliki "tujuanPembelajaran", "materi", "indikatorSoal" (format ABCD/jelas & terukur), "cognitiveLevel" (C1/C2/C3/C4/C5/C6), "difficulty" (Mudah/Sedang/Sulit), "sourceReference" (nama file sumber rujukan), dan "explanation" (pembahasan singkat kunci jawaban).
5. Tidak boleh ada soal berulang, ambigu, atau memiliki kunci jawaban keliru.
${analysisBrief}
${existingNote}

DOKUMEN SUMBER:
${context}`;

        const {
          result: response,
          modelUsed,
          usedFallback,
        } = await callGeminiQueued(
          modelId,
          (activeModel) =>
            ai.models.generateContent({
              model: activeModel,
              contents: prompt,
              config: {
                systemInstruction:
                  'Anda adalah penulis soal asesmen sumatif SMP bersertifikat di Indonesia. Hasilkan JSON valid berisi array questions sesuai jumlah yang diminta.',
                responseMimeType: 'application/json',
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  questions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        stimulus: { type: Type.STRING },
                        questionText: { type: Type.STRING },
                        options: {
                          type: Type.ARRAY,
                          items: {
                            type: Type.OBJECT,
                            properties: {
                              key: { type: Type.STRING },
                              text: { type: Type.STRING },
                            },
                          },
                        },
                        correctAnswer: { type: Type.STRING },
                        correctAnswers: { type: Type.ARRAY, items: { type: Type.STRING } },
                        bsAnswer: { type: Type.STRING },
                        matchingLeft: {
                          type: Type.ARRAY,
                          items: {
                            type: Type.OBJECT,
                            properties: {
                              id: { type: Type.STRING },
                              text: { type: Type.STRING },
                            },
                          },
                        },
                        matchingRight: {
                          type: Type.ARRAY,
                          items: {
                            type: Type.OBJECT,
                            properties: {
                              id: { type: Type.STRING },
                              text: { type: Type.STRING },
                            },
                          },
                        },
                        matchingKeys: {
                          type: Type.ARRAY,
                          items: {
                            type: Type.OBJECT,
                            properties: {
                              leftId: { type: Type.STRING },
                              rightId: { type: Type.STRING },
                            },
                          },
                        },
                        shortAnswerKey: { type: Type.STRING },
                        shortAnswerAlternatives: { type: Type.ARRAY, items: { type: Type.STRING } },
                        essayIdealAnswer: { type: Type.STRING },
                        essayRubric: {
                          type: Type.ARRAY,
                          items: {
                            type: Type.OBJECT,
                            properties: {
                              kriteria: { type: Type.STRING },
                              skorMaksimal: { type: Type.NUMBER },
                              deskriptor: { type: Type.STRING },
                            },
                          },
                        },
                        tujuanPembelajaran: { type: Type.STRING },
                        materi: { type: Type.STRING },
                        indikatorSoal: { type: Type.STRING },
                        cognitiveLevel: { type: Type.STRING },
                        difficulty: { type: Type.STRING },
                        sourceReference: { type: Type.STRING },
                        explanation: { type: Type.STRING },
                      },
                    },
                  },
                },
              },
            },
          }),
          isAborted
        );

        const parsed = safeJsonParse<{ questions?: Record<string, unknown>[] }>(
          response.text,
          'Format hasil soal dari AI tidak valid. Silakan coba generate ulang.'
        );
        const rawList = Array.isArray(parsed.questions) ? parsed.questions : [];
        if (rawList.length === 0) {
          throw new HttpError(502, 'AI tidak menghasilkan butir soal. Pastikan sumber materi cukup memadai.');
        }

        const validCog = new Set(['C1', 'C2', 'C3', 'C4', 'C5', 'C6']);
        const validDiff = new Set(['Mudah', 'Sedang', 'Sulit']);

        const normalized = rawList.slice(0, qty).map((q) => {
          const cog = validCog.has(String(q.cognitiveLevel)) ? String(q.cognitiveLevel) : 'C2';
          const diff = validDiff.has(String(q.difficulty)) ? String(q.difficulty) : 'Sedang';

          let matchingLeft = Array.isArray(q.matchingLeft)
            ? (q.matchingLeft as { id?: string; text?: string }[]).map((m, i) => ({
                id: String(m.id || i + 1),
                text: String(m.text || ''),
              }))
            : [];
          let matchingRight = Array.isArray(q.matchingRight)
            ? (q.matchingRight as { id?: string; text?: string }[]).map((m, i) => ({
                id: String(m.id || String.fromCharCode(65 + i)),
                text: String(m.text || ''),
              }))
            : [];
          let matchingKeys = Array.isArray(q.matchingKeys)
            ? (q.matchingKeys as { leftId?: string; rightId?: string }[]).map((k) => ({
                leftId: String(k.leftId || ''),
                rightId: String(k.rightId || ''),
              }))
            : [];

          // Shuffle right column for matching while preserving exact keys
          if (questionType === 'MENJODOHKAN' && matchingRight.length >= 2) {
            const oldTextsById = new Map(matchingRight.map((r) => [r.id, r.text]));
            const shuffledTexts = shuffleArray(matchingRight.map((r) => ({ oldId: r.id, text: r.text })));
            const newIdByOldId = new Map<string, string>();
            matchingRight = shuffledTexts.map((item, idx) => {
              const newId = String.fromCharCode(65 + idx);
              newIdByOldId.set(item.oldId, newId);
              return { id: newId, text: item.text };
            });
            matchingKeys = matchingKeys.map((k) => ({
              leftId: k.leftId,
              rightId: newIdByOldId.get(k.rightId) || k.rightId,
            }));
            if (matchingKeys.length === 0 && matchingLeft.length > 0 && oldTextsById.size > 0) {
              matchingKeys = matchingLeft.map((l, idx) => ({
                leftId: l.id,
                rightId: matchingRight[idx]?.id || 'A',
              }));
            }
          }

          const options = Array.isArray(q.options)
            ? (q.options as { key?: string; text?: string }[]).map((o, i) => ({
                key: String(o.key || String.fromCharCode(65 + i)).toUpperCase().slice(0, 2),
                text: String(o.text || ''),
              }))
            : [];

          return {
            type: questionType,
            stimulus: String(q.stimulus || '').trim(),
            questionText: String(q.questionText || '').trim(),
            options: questionType === 'PG' || questionType === 'PGK' ? options : [],
            correctAnswer:
              questionType === 'PG'
                ? String(q.correctAnswer || options[0]?.key || 'A').toUpperCase().slice(0, 2)
                : '',
            correctAnswers:
              questionType === 'PGK' && Array.isArray(q.correctAnswers)
                ? q.correctAnswers.map((a) => String(a).toUpperCase().slice(0, 2))
                : [],
            pgkVariant:
              pgkVariant === 'kombinasi_jawaban' || pgkVariant === 'ya_tidak_multi'
                ? pgkVariant
                : 'pernyataan_benar',
            bsAnswer: String(q.bsAnswer).toLowerCase().includes('salah') ? 'Salah' : 'Benar',
            matchingLeft: questionType === 'MENJODOHKAN' ? matchingLeft : [],
            matchingRight: questionType === 'MENJODOHKAN' ? matchingRight : [],
            matchingKeys: questionType === 'MENJODOHKAN' ? matchingKeys : [],
            shortAnswerKey: questionType === 'ISIAN' ? String(q.shortAnswerKey || '').trim() : '',
            shortAnswerAlternatives:
              questionType === 'ISIAN' && Array.isArray(q.shortAnswerAlternatives)
                ? q.shortAnswerAlternatives.map((s) => String(s).trim()).filter(Boolean)
                : [],
            essayIdealAnswer:
              questionType === 'URAIAN' ? String(q.essayIdealAnswer || '').trim() : '',
            essayRubric:
              questionType === 'URAIAN' && Array.isArray(q.essayRubric)
                ? (q.essayRubric as { kriteria?: string; skorMaksimal?: number; deskriptor?: string }[]).map(
                    (r) => ({
                      kriteria: String(r.kriteria || 'Kelengkapan jawaban'),
                      skorMaksimal: Number(r.skorMaksimal) || 1,
                      deskriptor: String(r.deskriptor || ''),
                    })
                  )
                : [],
            tujuanPembelajaran: String(q.tujuanPembelajaran || '').trim(),
            materi: String(q.materi || '').trim(),
            indikatorSoal: String(q.indikatorSoal || '').trim(),
            cognitiveLevel: cog,
            difficulty: diff,
            weight: Number(weightPerQuestion) || 2,
            sourceReference: String(q.sourceReference || sources[0]?.fileName || '').trim(),
            explanation: String(q.explanation || '').trim(),
          };
        });

        res.json({ questions: normalized, modelUsed, usedFallback });
      } catch (err) {
        sendGeminiError(res, err);
      }
    }
  );

  // 5. Improve or create alternative for a single question
  app.post(
    '/api/ai/improve-question',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      try {
        const { mode = 'improve', instruction = '', question, identity, sources, model } =
          req.body || {};
        if (!question || !question.type) {
          res.status(400).json({ error: 'Data soal wajib disertakan.' });
          return;
        }
        const modelId = resolveModel(model);
        const ai = getGeminiClient();
        const context = Array.isArray(sources) ? buildSourceContext(sources, 22_000) : '';
        const isAborted = watchResponseAbort(res);

        const actionText =
          mode === 'alternative'
            ? 'Buatlah SATU SOAL ALTERNATIF yang BARU (pertanyaan/stimulus berbeda) namun tetap mengukur indikator, bentuk soal, dan materi yang setara.'
            : 'Perbaikilah kualitas bahasa, ketepatan konsep, pengecoh, kejelasan stimulus, dan ketepatan kunci jawaban pada soal berikut agar bebas ambiguitas.';

        const prompt = `${actionText}
${instruction ? `Instruksi tambahan dari guru: ${String(instruction).slice(0, 500)}` : ''}

Identitas: ${identity?.subject || '-'}, Kelas ${identity?.grade || 'VIII'}, SMP Negeri 2 Darmaraja.
Bentuk soal WAJIB tetap: ${question.type} (bobot ${question.weight || 2}).

SOAL ASAL:
${JSON.stringify(
  {
    type: question.type,
    stimulus: question.stimulus,
    questionText: question.questionText,
    options: question.options,
    correctAnswer: question.correctAnswer,
    correctAnswers: question.correctAnswers,
    bsAnswer: question.bsAnswer,
    matchingLeft: question.matchingLeft,
    matchingRight: question.matchingRight,
    matchingKeys: question.matchingKeys,
    shortAnswerKey: question.shortAnswerKey,
    shortAnswerAlternatives: question.shortAnswerAlternatives,
    essayIdealAnswer: question.essayIdealAnswer,
    essayRubric: question.essayRubric,
    tujuanPembelajaran: question.tujuanPembelajaran,
    materi: question.materi,
    indikatorSoal: question.indikatorSoal,
    cognitiveLevel: question.cognitiveLevel,
    difficulty: question.difficulty,
    sourceReference: question.sourceReference,
  },
  null,
  2
)}

${context ? `DOKUMEN SUMBER (UTAMAKAN REFERENSI INI):\n${context}` : ''}`;

        const {
          result: response,
          modelUsed,
          usedFallback,
        } = await callGeminiQueued(
          modelId,
          (activeModel) =>
            ai.models.generateContent({
              model: activeModel,
              contents: prompt,
              config: {
                responseMimeType: 'application/json',
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  catatanPerubahan: { type: Type.STRING },
                  stimulus: { type: Type.STRING },
                  questionText: { type: Type.STRING },
                  options: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        key: { type: Type.STRING },
                        text: { type: Type.STRING },
                      },
                    },
                  },
                  correctAnswer: { type: Type.STRING },
                  correctAnswers: { type: Type.ARRAY, items: { type: Type.STRING } },
                  bsAnswer: { type: Type.STRING },
                  matchingLeft: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: { id: { type: Type.STRING }, text: { type: Type.STRING } },
                    },
                  },
                  matchingRight: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: { id: { type: Type.STRING }, text: { type: Type.STRING } },
                    },
                  },
                  matchingKeys: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: { leftId: { type: Type.STRING }, rightId: { type: Type.STRING } },
                    },
                  },
                  shortAnswerKey: { type: Type.STRING },
                  shortAnswerAlternatives: { type: Type.ARRAY, items: { type: Type.STRING } },
                  essayIdealAnswer: { type: Type.STRING },
                  essayRubric: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        kriteria: { type: Type.STRING },
                        skorMaksimal: { type: Type.NUMBER },
                        deskriptor: { type: Type.STRING },
                      },
                    },
                  },
                  tujuanPembelajaran: { type: Type.STRING },
                  materi: { type: Type.STRING },
                  indikatorSoal: { type: Type.STRING },
                  cognitiveLevel: { type: Type.STRING },
                  difficulty: { type: Type.STRING },
                  sourceReference: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                },
              },
            },
          }),
          isAborted
        );

        const parsed = safeJsonParse<Record<string, unknown>>(
          response.text,
          'Gagal membaca usulan perbaikan soal dari AI.'
        );
        res.json({ suggestion: parsed, modelUsed, usedFallback });
      } catch (err) {
        sendGeminiError(res, err);
      }
    }
  );

  // 6. Validate Questions with AI (9 required criteria)
  app.post(
    '/api/ai/validate-questions',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      try {
        const { questions, identity, sources, analysis, model } = req.body || {};
        if (!Array.isArray(questions) || questions.length === 0) {
          res.status(400).json({ error: 'Belum ada soal untuk divalidasi.' });
          return;
        }
        const modelId = resolveModel(model);
        const ai = getGeminiClient();
        const context = Array.isArray(sources) ? buildSourceContext(sources, 36_000) : '';
        const isAborted = watchResponseAbort(res);

        const compactQuestions = questions.map((q: Record<string, unknown>, i: number) => ({
          id: q.id,
          nomor: i + 1,
          type: q.type,
          stimulus: String(q.stimulus || '').slice(0, 400),
          questionText: q.questionText,
          options: q.options,
          correctAnswer: q.correctAnswer,
          correctAnswers: q.correctAnswers,
          bsAnswer: q.bsAnswer,
          matchingLeft: q.matchingLeft,
          matchingRight: q.matchingRight,
          matchingKeys: q.matchingKeys,
          shortAnswerKey: q.shortAnswerKey,
          essayIdealAnswer: String(q.essayIdealAnswer || '').slice(0, 400),
          tujuanPembelajaran: q.tujuanPembelajaran,
          materi: q.materi,
          indikatorSoal: q.indikatorSoal,
          cognitiveLevel: q.cognitiveLevel,
          difficulty: q.difficulty,
        }));

        const prompt = `Anda adalah tim penelaah (reviewer) instrumen asesmen sumatif SMP Negeri 2 Darmaraja.
Lakukan validasi menyeluruh terhadap ${compactQuestions.length} soal berikut pada 9 aspek wajib:
1. kesesuaianAtp (sesuai ATP/TP)
2. kesesuaianMateri (didukung sumber materi yang diunggah)
3. kesesuaianIndikator (soal cocok dengan indikatornya)
4. ketepatanKunci (kunci jawaban benar & tunggal untuk PG / multi benar untuk PGK)
5. kejelasanBahasa (bahasa Indonesia baku & komunikatif)
6. bebasAmbiguitas (tidak bermakna ganda)
7. bebasDuplikasi (tidak duplikat dengan soal lain)
8. kesesuaianKesulitan (label Mudah/Sedang/Sulit sesuai isi soal)
9. kesesuaianKognitif (label C1-C6 sesuai tuntutan berpikir soal)

Berikan status per soal:
- "Sesuai": jika seluruh 9 aspek terpenuhi.
- "Perlu diperiksa": jika ada 1-2 catatan minor (misal bahasa bisa diperhalus, label kesulitan sedikit bergeser).
- "Perlu diperbaiki": jika ada kesalahan substansi, kunci salah/ambigu, di luar materi sumber, atau duplikat.

Mapel: ${identity?.subject || '-'}, Kelas: ${identity?.grade || 'VIII'}.
${analysis?.atp?.length ? `ATP: ${analysis.atp.slice(0, 10).join('; ')}` : ''}

DAFTAR SOAL:
${JSON.stringify(compactQuestions)}

${context ? `DOKUMEN SUMBER:\n${context}` : ''}`;

        const {
          result: response,
          modelUsed,
          usedFallback,
        } = await callGeminiQueued(
          modelId,
          (activeModel) =>
            ai.models.generateContent({
              model: activeModel,
              contents: prompt,
              config: {
                responseMimeType: 'application/json',
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  ringkasan: { type: Type.STRING },
                  duplikasiTerdeteksi: { type: Type.ARRAY, items: { type: Type.STRING } },
                  results: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        id: { type: Type.STRING },
                        status: { type: Type.STRING },
                        catatan: { type: Type.STRING },
                        saranPerbaikan: { type: Type.STRING },
                        checks: {
                          type: Type.OBJECT,
                          properties: {
                            kesesuaianAtp: { type: Type.BOOLEAN },
                            kesesuaianMateri: { type: Type.BOOLEAN },
                            kesesuaianIndikator: { type: Type.BOOLEAN },
                            ketepatanKunci: { type: Type.BOOLEAN },
                            kejelasanBahasa: { type: Type.BOOLEAN },
                            bebasAmbiguitas: { type: Type.BOOLEAN },
                            bebasDuplikasi: { type: Type.BOOLEAN },
                            kesesuaianKesulitan: { type: Type.BOOLEAN },
                            kesesuaianKognitif: { type: Type.BOOLEAN },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          }),
          isAborted
        );

        const parsed = safeJsonParse<{
          ringkasan?: string;
          duplikasiTerdeteksi?: string[];
          results?: Record<string, unknown>[];
        }>(response.text, 'Gagal membaca laporan validasi dari AI.');

        const nowIso = new Date().toISOString();
        const normalizedResults = (Array.isArray(parsed.results) ? parsed.results : []).map((r) => {
          const rawStatus = String(r.status || '');
          const status =
            rawStatus === 'Perlu diperbaiki'
              ? 'Perlu diperbaiki'
              : rawStatus === 'Perlu diperiksa'
              ? 'Perlu diperiksa'
              : 'Sesuai';
          const c = (r.checks as Record<string, unknown>) || {};
          return {
            id: String(r.id || ''),
            status,
            catatan: String(r.catatan || 'Tidak ada catatan khusus.'),
            saranPerbaikan: String(r.saranPerbaikan || ''),
            validatedAt: nowIso,
            checks: {
              kesesuaianAtp: c.kesesuaianAtp !== false,
              kesesuaianMateri: c.kesesuaianMateri !== false,
              kesesuaianIndikator: c.kesesuaianIndikator !== false,
              ketepatanKunci: c.ketepatanKunci !== false,
              kejelasanBahasa: c.kejelasanBahasa !== false,
              bebasAmbiguitas: c.bebasAmbiguitas !== false,
              bebasDuplikasi: c.bebasDuplikasi !== false,
              kesesuaianKesulitan: c.kesesuaianKesulitan !== false,
              kesesuaianKognitif: c.kesesuaianKognitif !== false,
            },
          };
        });

        res.json({
          modelUsed,
          usedFallback,
          validatedAt: nowIso,
          ringkasan: String(parsed.ringkasan || ''),
          duplikasiTerdeteksi: Array.isArray(parsed.duplikasiTerdeteksi)
            ? parsed.duplikasiTerdeteksi.map(String)
            : [],
          results: normalizedResults,
        });
      } catch (err) {
        sendGeminiError(res, err);
      }
    }
  );

  // Vite middleware in development, static dist in production
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'), (err) => {
        if (err) next(err);
      });
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server Asesmen Sumatif SMPN 2 Darmaraja berjalan pada port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Gagal menjalankan server:', err);
  process.exit(1);
});
