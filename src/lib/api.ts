import {
  AllowedModelId,
  AssessmentIdentity,
  PgkVariant,
  QualityConfig,
  Question,
  QuestionType,
  QuestionValidation,
  SourceAnalysis,
  SourceMaterial,
} from '../types';
import { getAuthBearerHeader } from './firebase';

async function readJsonOrThrow<T>(resp: Response): Promise<T> {
  const text = await resp.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    if (!resp.ok) {
      throw new Error(`Kesalahan server (${resp.status}). Silakan coba beberapa saat lagi.`);
    }
    throw new Error('Respons server tidak valid.');
  }
  if (!resp.ok) {
    throw new Error(String(data.error || `Permintaan gagal (${resp.status}).`));
  }
  return data as T;
}

const waitMs = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function fetchAiJson<T>(
  url: string,
  body: unknown,
  options: {
    maxRetries?: number;
    onWait?: (seconds: number, attempt: number) => void;
    onFallback?: (modelUsed: string) => void;
  } = {}
): Promise<T> {
  const maxRetries = options.maxRetries ?? 1;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const headers = await getAuthBearerHeader();
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

    if ((resp.status === 429 || resp.status === 503) && attempt < maxRetries) {
      const headerSec = Number(resp.headers.get('Retry-After'));
      const waitSec =
        Number.isFinite(headerSec) && headerSec > 0
          ? Math.min(Math.max(Math.ceil(headerSec), 6), 30)
          : resp.status === 429
          ? 15
          : 8;
      options.onWait?.(waitSec, attempt + 1);
      await waitMs(waitSec * 1000);
      continue;
    }

    const parsed = await readJsonOrThrow<T & { usedFallback?: boolean; modelUsed?: string }>(resp);
    if (parsed && typeof parsed === 'object' && parsed.usedFallback && parsed.modelUsed) {
      options.onFallback?.(parsed.modelUsed);
    }
    return parsed;
  }

  throw new Error('Antrean AI sedang padat. Silakan coba lagi beberapa saat lagi.');
}

export interface ParsedFileResult {
  fileName: string;
  fileSize: number;
  fileType: string;
  mimeType: string;
  extractionMethod: 'docx' | 'pdf' | 'xlsx' | 'pptx' | 'txt' | 'ocr_gemini';
  status: 'success' | 'error';
  errorMessage: string;
  extractedText: string;
  charCount: number;
  pageOrSlideCount: number;
}

export async function uploadAndParseDocuments(
  files: File[],
  options: { forceOcr?: boolean; model?: AllowedModelId } = {}
): Promise<ParsedFileResult[]> {
  const headers = await getAuthBearerHeader();
  const form = new FormData();
  for (const f of files) {
    form.append('files', f);
  }
  form.append('forceOcr', options.forceOcr ? 'true' : 'false');
  if (options.model) form.append('model', options.model);

  const resp = await fetch('/api/parse-document', {
    method: 'POST',
    headers,
    body: form,
  });
  const data = await readJsonOrThrow<{ files: ParsedFileResult[] }>(resp);
  return data.files;
}

export async function analyzeSourcesWithAI(params: {
  sources: Pick<SourceMaterial, 'fileName' | 'extractedText'>[];
  identity: AssessmentIdentity;
  model: AllowedModelId;
}): Promise<SourceAnalysis> {
  const data = await fetchAiJson<{ analysis: SourceAnalysis }>('/api/ai/analyze-sources', params);
  return data.analysis;
}

export async function recommendCompositionWithAI(params: {
  identity: AssessmentIdentity;
  targetTotalQuestions: number;
  analysisSummary?: string;
  model: AllowedModelId;
}): Promise<{
  alasan: string;
  distribusi: { type: QuestionType; count: number; weightPerQuestion: number }[];
}> {
  return fetchAiJson('/api/ai/recommend-composition', params);
}

export async function generateQuestionBatchWithAI(
  params: {
    questionType: QuestionType;
    count: number;
    weightPerQuestion: number;
    pgOptionCount: 4 | 5;
    pgkVariant: PgkVariant;
    matchingPairCount: number;
    identity: AssessmentIdentity;
    sources: Pick<SourceMaterial, 'fileName' | 'extractedText'>[];
    analysis: SourceAnalysis | null;
    quality: QualityConfig;
    existingQuestionTexts: string[];
    model: AllowedModelId;
  },
  callbacks?: {
    onWait?: (seconds: number, attempt: number) => void;
    onFallback?: (modelUsed: string) => void;
  }
): Promise<
  Omit<
    Question,
    | 'id'
    | 'assessmentId'
    | 'ownerId'
    | 'orderIndex'
    | 'locked'
    | 'approved'
    | 'validation'
    | 'createdAt'
    | 'updatedAt'
  >[]
> {
  const data = await fetchAiJson<{
    questions: Omit<
      Question,
      | 'id'
      | 'assessmentId'
      | 'ownerId'
      | 'orderIndex'
      | 'locked'
      | 'approved'
      | 'validation'
      | 'createdAt'
      | 'updatedAt'
    >[];
  }>('/api/ai/generate-questions', params, callbacks);
  return data.questions;
}

export async function improveQuestionWithAI(params: {
  mode: 'improve' | 'alternative';
  instruction?: string;
  question: Question;
  identity: AssessmentIdentity;
  sources: Pick<SourceMaterial, 'fileName' | 'extractedText'>[];
  model: AllowedModelId;
}): Promise<Partial<Question> & { catatanPerubahan?: string }> {
  const data = await fetchAiJson<{
    suggestion: Partial<Question> & { catatanPerubahan?: string };
  }>('/api/ai/improve-question', params);
  return data.suggestion;
}

export async function validateQuestionsWithAI(params: {
  questions: Question[];
  identity: AssessmentIdentity;
  sources: Pick<SourceMaterial, 'fileName' | 'extractedText'>[];
  analysis: SourceAnalysis | null;
  model: AllowedModelId;
}): Promise<{
  modelUsed: string;
  validatedAt: string;
  ringkasan: string;
  duplikasiTerdeteksi: string[];
  results: (QuestionValidation & { id: string })[];
}> {
  return fetchAiJson('/api/ai/validate-questions', params);
}
