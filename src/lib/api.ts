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
  const headers = await getAuthBearerHeader();
  const resp = await fetch('/api/ai/analyze-sources', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(params),
  });
  const data = await readJsonOrThrow<{ analysis: SourceAnalysis }>(resp);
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
  const headers = await getAuthBearerHeader();
  const resp = await fetch('/api/ai/recommend-composition', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(params),
  });
  return readJsonOrThrow(resp);
}

export async function generateQuestionBatchWithAI(params: {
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
}): Promise<Omit<Question, 'id' | 'assessmentId' | 'ownerId' | 'orderIndex' | 'locked' | 'approved' | 'validation' | 'createdAt' | 'updatedAt'>[]> {
  const headers = await getAuthBearerHeader();
  const resp = await fetch('/api/ai/generate-questions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(params),
  });
  const data = await readJsonOrThrow<{
    questions: Omit<
      Question,
      'id' | 'assessmentId' | 'ownerId' | 'orderIndex' | 'locked' | 'approved' | 'validation' | 'createdAt' | 'updatedAt'
    >[];
  }>(resp);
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
  const headers = await getAuthBearerHeader();
  const resp = await fetch('/api/ai/improve-question', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(params),
  });
  const data = await readJsonOrThrow<{
    suggestion: Partial<Question> & { catatanPerubahan?: string };
  }>(resp);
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
  const headers = await getAuthBearerHeader();
  const resp = await fetch('/api/ai/validate-questions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(params),
  });
  return readJsonOrThrow(resp);
}
