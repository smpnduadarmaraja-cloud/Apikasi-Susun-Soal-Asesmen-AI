export type UserRole = 'wakasek_kurikulum' | 'guru' | 'penelaah';

export type QuestionType =
  | 'PG'
  | 'PGK'
  | 'BS'
  | 'MENJODOHKAN'
  | 'ISIAN'
  | 'URAIAN';

export type DifficultyLevel = 'Mudah' | 'Sedang' | 'Sulit';

export type CognitiveLevel = 'C1' | 'C2' | 'C3' | 'C4' | 'C5' | 'C6';

export type PgkVariant = 'pernyataan_benar' | 'kombinasi_jawaban' | 'ya_tidak_multi';

export type ValidationStatus = 'Sesuai' | 'Perlu diperiksa' | 'Perlu diperbaiki';

export type AssessmentStatus = 'draft' | 'generated' | 'validated' | 'final' | 'locked';

export type NavSection =
  | 'dashboard'
  | 'identitas'
  | 'sumber'
  | 'analisis'
  | 'komposisi'
  | 'generator'
  | 'editor'
  | 'validasi'
  | 'kisikisi'
  | 'kunci'
  | 'kartu'
  | 'preview'
  | 'ekspor'
  | 'arsip'
  | 'pengaturan';

export type AllowedModelId = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  nip: string;
  subject: string;
  role: UserRole;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SchoolSettings {
  id: string;
  governmentHeader: string;
  departmentHeader: string;
  schoolName: string;
  schoolAddress: string;
  principalName: string;
  principalNip: string;
  defaultAcademicYear: string;
  defaultCurriculum: string;
  defaultAiModel: AllowedModelId;
  defaultMarginsMm: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  };
  defaultFontFamily: 'Times New Roman' | 'Calibri' | 'Arial' | 'Georgia';
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface SourceMaterial {
  id: string;
  ownerId: string;
  ownerName: string;
  fileName: string;
  fileSize: number;
  fileType: string;
  mimeType: string;
  extractionMethod: 'docx' | 'pdf' | 'xlsx' | 'pptx' | 'txt' | 'ocr_gemini' | 'manual';
  status: 'success' | 'error';
  errorMessage: string;
  extractedText: string;
  charCount: number;
  pageOrSlideCount: number;
  subject: string;
  grade: 'VII' | 'VIII' | 'IX';
  semester: 'Ganjil' | 'Genap';
  academicYear: string;
  tags: string[];
  sharedWithSchool: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TopicGroup {
  topik: string;
  ringkasan: string;
  subtopik: string[];
  sumberDokumen: string[];
}

export interface DocumentLink {
  dokumenA: string;
  dokumenB: string;
  keterkaitan: string;
}

export interface SourceWarning {
  tipe: 'kekurangan' | 'pertentangan' | 'duplikasi';
  pesan: string;
  sumberTerkait: string;
}

export interface SourceAnalysis {
  analyzedAt: string;
  modelUsed: string;
  ringkasanUmum: string;
  atp: string[];
  tujuanPembelajaran: string[];
  lingkupMateri: string[];
  konsepPenting: string[];
  indikatorPembelajaran: string[];
  kompetensiTarget: string[];
  kelompokTopik: TopicGroup[];
  keterkaitanDokumen: DocumentLink[];
  materiBerulang: string[];
  peringatanKekurangan: SourceWarning[];
}

export interface TypeCompositionRow {
  type: QuestionType;
  count: number;
  weightPerQuestion: number;
  totalWeight: number;
}

export interface CompositionConfig {
  mode: 'otomatis' | 'manual';
  pgOptionCount: 4 | 5;
  pgkVariant: PgkVariant;
  matchingPairCount: number;
  rows: Record<QuestionType, TypeCompositionRow>;
  targetTotalScore: number;
}

export interface QualityConfig {
  difficultyPercent: Record<DifficultyLevel, number>;
  cognitivePercent: Record<CognitiveLevel, number>;
  characteristics: string[];
}

export interface AssessmentIdentity {
  schoolName: string;
  subject: string;
  grade: 'VII' | 'VIII' | 'IX';
  semester: 'Ganjil' | 'Genap';
  academicYear: string;
  assessmentTypePreset: string;
  customAssessmentTitle: string;
  fullDocumentTitle: string;
  curriculum: string;
  timeAllocation: string;
  targetQuestionCount: number;
  authorName: string;
  authorNip: string;
  examDate: string;
  generalInstructions: string[];
  sectionInstructions: Record<QuestionType, string>;
}

export interface ExportPreferences {
  paperSize: 'A4';
  marginTopMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  marginRightMm: number;
  fontFamily: 'Times New Roman' | 'Calibri' | 'Arial' | 'Georgia';
  fontSizePt: number;
  pgColumns: 1 | 2;
  includeLogo: boolean;
  includePageNumbers: boolean;
  includeHeaderFooter: boolean;
}

export interface MatchingItem {
  id: string;
  text: string;
}

export interface MatchingPairKey {
  leftId: string;
  rightId: string;
}

export interface RubricCriterion {
  kriteria: string;
  skorMaksimal: number;
  deskriptor: string;
}

export interface QuestionValidationCheck {
  kesesuaianAtp: boolean;
  kesesuaianMateri: boolean;
  kesesuaianIndikator: boolean;
  ketepatanKunci: boolean;
  kejelasanBahasa: boolean;
  bebasAmbiguitas: boolean;
  bebasDuplikasi: boolean;
  kesesuaianKesulitan: boolean;
  kesesuaianKognitif: boolean;
}

export interface QuestionValidation {
  status: ValidationStatus;
  catatan: string;
  saranPerbaikan: string;
  checks: QuestionValidationCheck;
  validatedAt: string;
}

export interface Question {
  id: string;
  assessmentId: string;
  ownerId: string;
  type: QuestionType;
  orderIndex: number;
  stimulus: string;
  questionText: string;
  // PG & PGK options: [{ key: 'A', text: '...' }]
  options: { key: string; text: string }[];
  // PG single key e.g. 'A'
  correctAnswer: string;
  // PGK multiple keys e.g. ['A', 'C']
  correctAnswers: string[];
  pgkVariant: PgkVariant;
  // Benar-Salah: 'Benar' | 'Salah'
  bsAnswer: 'Benar' | 'Salah';
  // Menjodohkan
  matchingLeft: MatchingItem[];
  matchingRight: MatchingItem[];
  matchingKeys: MatchingPairKey[];
  // Isian singkat
  shortAnswerKey: string;
  shortAnswerAlternatives: string[];
  // Uraian
  essayIdealAnswer: string;
  essayRubric: RubricCriterion[];
  // Metadata for kisi-kisi & kartu soal
  tujuanPembelajaran: string;
  materi: string;
  indikatorSoal: string;
  cognitiveLevel: CognitiveLevel;
  difficulty: DifficultyLevel;
  weight: number;
  sourceReference: string;
  explanation: string;
  // Curation flags
  locked: boolean;
  approved: boolean;
  validation: QuestionValidation | null;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ValidationSummary {
  validatedAt: string;
  modelUsed: string;
  totalChecked: number;
  sesuaiCount: number;
  perluDiperiksaCount: number;
  perluDiperbaikiCount: number;
  ringkasan: string;
  duplikasiTerdeteksi: string[];
}

export interface Assessment {
  id: string;
  ownerId: string;
  ownerName: string;
  status: AssessmentStatus;
  identity: AssessmentIdentity;
  sourceIds: string[];
  analysis: SourceAnalysis | null;
  composition: CompositionConfig;
  quality: QualityConfig;
  exportPrefs: ExportPreferences;
  aiModel: AllowedModelId;
  questionCount: number;
  totalWeight: number;
  validationSummary: ValidationSummary | null;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BackupPayload {
  version: string;
  exportedAt: string;
  school: string;
  sourceMaterials: SourceMaterial[];
  assessments: {
    assessment: Assessment;
    questions: Question[];
  }[];
}
