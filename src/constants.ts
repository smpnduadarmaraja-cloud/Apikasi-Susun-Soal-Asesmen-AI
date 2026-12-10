import {
  AllowedModelId,
  AssessmentIdentity,
  CognitiveLevel,
  CompositionConfig,
  DifficultyLevel,
  ExportPreferences,
  QualityConfig,
  QuestionType,
  SchoolSettings,
} from './types';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'smpnduadarmaraja@gmail.com';

export const SCHOOL_OFFICIAL = {
  governmentHeader: 'PEMERINTAH KABUPATEN SUMEDANG',
  departmentHeader: 'DINAS PENDIDIKAN',
  schoolName: 'SMP NEGERI 2 DARMARAJA',
  schoolAddress:
    'Alamat: Jalan Pataruman, Desa Neglasari, Kecamatan Darmaraja, Kabupaten Sumedang, Jawa Barat.',
};

export const SCHOOL_CREST_URL = '/assets/aistudio/duraja-01-removebg-preview_2b169c86.png';
export const SCHOOL_CAMPUS_URL = '/src/assets/images/school_campus_editorial_1796705556039.jpg';

export const ALLOWED_AI_MODELS: {
  id: AllowedModelId;
  label: string;
  description: string;
}[] = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Flash (Direkomendasikan)',
    description:
      'Seimbang dalam ketajaman analisis ATP, penyusunan soal HOTS, validasi, serta OCR dokumen pindaian.',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite (Cepat)',
    description:
      'Respons lebih cepat untuk penyusunan soal dalam jumlah besar atau perbaikan butir soal singkat.',
  },
];

export const SUBJECT_OPTIONS: string[] = [
  'Pendidikan Agama dan Budi Pekerti',
  'Pendidikan Pancasila',
  'Bahasa Indonesia',
  'Matematika',
  'Ilmu Pengetahuan Alam (IPA)',
  'Ilmu Pengetahuan Sosial (IPS)',
  'Bahasa Inggris',
  'Pendidikan Jasmani, Olahraga, dan Kesehatan (PJOK)',
  'Informatika',
  'Seni Budaya dan Prakarya',
  'Bahasa Sunda',
  'Prakarya',
];

export const ASSESSMENT_TYPE_PRESETS: {
  value: string;
  label: string;
  heading: string;
}[] = [
  {
    value: 'SAS_GANJIL',
    label: 'Asesmen Sumatif Akhir Semester Ganjil',
    heading: 'ASESMEN SUMATIF AKHIR SEMESTER GANJIL',
  },
  {
    value: 'SAS_GENAP',
    label: 'Asesmen Sumatif Akhir Semester Genap',
    heading: 'ASESMEN SUMATIF AKHIR SEMESTER GENAP',
  },
  {
    value: 'SAT',
    label: 'Asesmen Sumatif Akhir Tahun',
    heading: 'ASESMEN SUMATIF AKHIR TAHUN',
  },
  {
    value: 'SAJ',
    label: 'Asesmen Sumatif Akhir Jenjang',
    heading: 'ASESMEN SUMATIF AKHIR JENJANG',
  },
  {
    value: 'LAINNYA',
    label: 'Asesmen Sumatif lainnya (tulis sendiri)',
    heading: 'ASESMEN SUMATIF',
  },
];

export const QUESTION_TYPE_ORDER: QuestionType[] = [
  'PG',
  'PGK',
  'BS',
  'MENJODOHKAN',
  'ISIAN',
  'URAIAN',
];

export const QUESTION_TYPE_META: Record<
  QuestionType,
  {
    roman: string;
    label: string;
    shortLabel: string;
    heading: string;
    defaultInstruction: string;
    description: string;
  }
> = {
  PG: {
    roman: 'I',
    label: 'Pilihan Ganda',
    shortLabel: 'PG',
    heading: 'PILIHAN GANDA',
    defaultInstruction:
      'Pilihlah satu jawaban yang paling benar dengan memberi tanda silang (X) pada huruf A, B, C, atau D pada lembar jawaban yang tersedia!',
    description: 'Satu jawaban benar dengan pengecoh logis (A–D atau A–E).',
  },
  PGK: {
    roman: 'II',
    label: 'Pilihan Ganda Kompleks',
    shortLabel: 'PGK',
    heading: 'PILIHAN GANDA KOMPLEKS',
    defaultInstruction:
      'Berilah tanda centang (✓) pada lebih dari satu pilihan jawaban yang benar sesuai perintah pada setiap soal!',
    description: 'Lebih dari satu jawaban benar; mendukung variasi pernyataan atau kombinasi.',
  },
  BS: {
    roman: 'III',
    label: 'Benar-Salah',
    shortLabel: 'B-S',
    heading: 'BENAR-SALAH',
    defaultInstruction:
      'Tentukan apakah setiap pernyataan berikut Benar (B) atau Salah (S) berdasarkan konsep yang telah dipelajari!',
    description: 'Pernyataan tegas tanpa makna ganda dengan kunci Benar atau Salah.',
  },
  MENJODOHKAN: {
    roman: 'IV',
    label: 'Menjodohkan',
    shortLabel: 'Jodoh',
    heading: 'MENJODOHKAN',
    defaultInstruction:
      'Pasangkan setiap pernyataan atau istilah pada Kolom A dengan jawaban yang tepat pada Kolom B (urutan jawaban telah diacak)!',
    description: 'Dua kelompok informasi dengan pasangan teracak dan kunci akurat.',
  },
  ISIAN: {
    roman: 'V',
    label: 'Isian Singkat',
    shortLabel: 'Isian',
    heading: 'ISIAN SINGKAT',
    defaultInstruction:
      'Isilah titik-titik pada setiap pertanyaan berikut dengan jawaban yang singkat, tepat, dan jelas!',
    description: 'Jawaban singkat spesifik beserta alternatif jawaban yang diterima.',
  },
  URAIAN: {
    roman: 'VI',
    label: 'Uraian',
    shortLabel: 'Uraian',
    heading: 'URAIAN',
    defaultInstruction:
      'Jawablah pertanyaan-pertanyaan berikut secara lengkap, runtut, dan jelas beserta alasan atau langkah penyelesaiannya!',
    description: 'Mengukur analisis/evaluasi/kreasi lengkap dengan jawaban ideal dan rubrik.',
  },
};

export const COGNITIVE_LEVELS: {
  code: CognitiveLevel;
  label: string;
  category: 'LOTS' | 'MOTS' | 'HOTS';
}[] = [
  { code: 'C1', label: 'Mengingat', category: 'LOTS' },
  { code: 'C2', label: 'Memahami', category: 'LOTS' },
  { code: 'C3', label: 'Mengaplikasikan', category: 'MOTS' },
  { code: 'C4', label: 'Menganalisis', category: 'HOTS' },
  { code: 'C5', label: 'Mengevaluasi', category: 'HOTS' },
  { code: 'C6', label: 'Mencipta', category: 'HOTS' },
];

export const DIFFICULTY_LEVELS: DifficultyLevel[] = ['Mudah', 'Sedang', 'Sulit'];

export const QUESTION_CHARACTERISTICS: { id: string; label: string }[] = [
  { id: 'pemahaman_konsep', label: 'Soal berbasis pemahaman konsep' },
  { id: 'penerapan', label: 'Soal berbasis penerapan' },
  { id: 'pemecahan_masalah', label: 'Soal berbasis pemecahan masalah' },
  { id: 'literasi', label: 'Soal berbasis literasi' },
  { id: 'numerasi', label: 'Soal berbasis numerasi' },
  { id: 'stimulus', label: 'Soal berbasis stimulus' },
  { id: 'kontekstual', label: 'Soal kontekstual dalam kehidupan sehari-hari' },
  { id: 'hots', label: 'Soal HOTS (Higher Order Thinking Skills)' },
];

export const DEFAULT_GENERAL_INSTRUCTIONS: string[] = [
  'Berdoalah sebelum mengerjakan soal.',
  'Tuliskan identitas (nama, kelas, nomor peserta) pada lembar jawaban.',
  'Bacalah setiap soal dengan teliti sebelum menjawab.',
  'Kerjakan soal sesuai petunjuk masing-masing bentuk soal.',
  'Periksa kembali jawaban sebelum dikumpulkan kepada pengawas.',
];

export const DEFAULT_SCHOOL_SETTINGS: SchoolSettings = {
  id: 'default',
  governmentHeader: SCHOOL_OFFICIAL.governmentHeader,
  departmentHeader: SCHOOL_OFFICIAL.departmentHeader,
  schoolName: SCHOOL_OFFICIAL.schoolName,
  schoolAddress: SCHOOL_OFFICIAL.schoolAddress,
  principalName: 'Kepala SMP Negeri 2 Darmaraja',
  principalNip: '-',
  defaultAcademicYear: '2026/2027',
  defaultCurriculum: 'Kurikulum Merdeka',
  defaultAiModel: 'gemini-4-hydrogen',
  defaultMarginsMm: {
    top: 15,
    bottom: 15,
    left: 18,
    right: 15,
  },
  defaultFontFamily: 'Times New Roman',
};

export function createDefaultIdentity(
  authorName = '',
  authorNip = '',
  subject = 'Ilmu Pengetahuan Alam (IPA)',
  academicYear = '2026/2027',
  curriculum = 'Kurikulum Merdeka'
): AssessmentIdentity {
  return {
    schoolName: SCHOOL_OFFICIAL.schoolName,
    subject,
    grade: 'VIII',
    semester: 'Ganjil',
    academicYear,
    assessmentTypePreset: 'SAS_GANJIL',
    customAssessmentTitle: '',
    fullDocumentTitle: 'ASESMEN SUMATIF AKHIR SEMESTER GANJIL',
    curriculum,
    timeAllocation: '90 Menit',
    targetQuestionCount: 25,
    authorName,
    authorNip,
    examDate: new Date().toISOString().slice(0, 10),
    generalInstructions: [...DEFAULT_GENERAL_INSTRUCTIONS],
    sectionInstructions: {
      PG: QUESTION_TYPE_META.PG.defaultInstruction,
      PGK: QUESTION_TYPE_META.PGK.defaultInstruction,
      BS: QUESTION_TYPE_META.BS.defaultInstruction,
      MENJODOHKAN: QUESTION_TYPE_META.MENJODOHKAN.defaultInstruction,
      ISIAN: QUESTION_TYPE_META.ISIAN.defaultInstruction,
      URAIAN: QUESTION_TYPE_META.URAIAN.defaultInstruction,
    },
  };
}

export function createDefaultComposition(): CompositionConfig {
  return {
    mode: 'manual',
    pgOptionCount: 4,
    pgkVariant: 'pernyataan_benar',
    matchingPairCount: 4,
    targetTotalScore: 100,
    rows: {
      PG: { type: 'PG', count: 10, weightPerQuestion: 2, totalWeight: 20 },
      PGK: { type: 'PGK', count: 4, weightPerQuestion: 4, totalWeight: 16 },
      BS: { type: 'BS', count: 4, weightPerQuestion: 2, totalWeight: 8 },
      MENJODOHKAN: { type: 'MENJODOHKAN', count: 2, weightPerQuestion: 8, totalWeight: 16 },
      ISIAN: { type: 'ISIAN', count: 3, weightPerQuestion: 4, totalWeight: 12 },
      URAIAN: { type: 'URAIAN', count: 2, weightPerQuestion: 14, totalWeight: 28 },
    },
  };
}

export function createDefaultQuality(): QualityConfig {
  return {
    difficultyPercent: {
      Mudah: 30,
      Sedang: 50,
      Sulit: 20,
    },
    cognitivePercent: {
      C1: 10,
      C2: 20,
      C3: 30,
      C4: 25,
      C5: 10,
      C6: 5,
    },
    characteristics: ['pemahaman_konsep', 'penerapan', 'kontekstual', 'stimulus'],
  };
}

export function createDefaultExportPrefs(): ExportPreferences {
  return {
    paperSize: 'A4',
    marginTopMm: 15,
    marginBottomMm: 15,
    marginLeftMm: 18,
    marginRightMm: 15,
    fontFamily: 'Times New Roman',
    fontSizePt: 11,
    pgColumns: 1,
    includeLogo: true,
    includePageNumbers: true,
    includeHeaderFooter: true,
  };
}

export const ROLE_LABELS: Record<string, string> = {
  wakasek_kurikulum: 'Wakasek Kurikulum (Admin)',
  guru: 'Guru Mata Pelajaran',
  penelaah: 'Penelaah / Reviewer Soal',
};

export const PGK_VARIANT_LABELS: Record<string, string> = {
  pernyataan_benar: 'Memilih beberapa pernyataan benar',
  kombinasi_jawaban: 'Kombinasi jawaban benar (multi-opsi)',
  ya_tidak_multi: 'Analisis multi-pernyataan (centang yang sesuai)',
};

export const WORKFLOW_STEPS = [
  { step: 1, title: 'Buat asesmen baru', section: 'arsip' as const },
  { step: 2, title: 'Isi identitas asesmen', section: 'identitas' as const },
  { step: 3, title: 'Unggah ATP & materi', section: 'sumber' as const },
  { step: 4, title: 'Analisis sumber AI', section: 'analisis' as const },
  { step: 5, title: 'Atur komposisi 6 bentuk', section: 'komposisi' as const },
  { step: 6, title: 'Atur kesulitan & Bloom', section: 'komposisi' as const },
  { step: 7, title: 'Jalankan generator AI', section: 'generator' as const },
  { step: 8, title: 'Edit & kurasi soal', section: 'editor' as const },
  { step: 9, title: 'Validasi soal AI', section: 'validasi' as const },
  { step: 10, title: 'Kisi-kisi, kunci & kartu', section: 'kisikisi' as const },
  { step: 11, title: 'Pratinjau naskah A4', section: 'preview' as const },
  { step: 12, title: 'Ekspor Word/PDF/Excel', section: 'ekspor' as const },
  { step: 13, title: 'Simpan ke arsip', section: 'arsip' as const },
];
