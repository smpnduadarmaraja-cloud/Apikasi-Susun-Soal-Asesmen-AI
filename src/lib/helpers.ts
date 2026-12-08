import { QUESTION_TYPE_ORDER } from '../constants';
import { CompositionConfig, Question, QuestionType } from '../types';

export interface NumberedQuestion extends Question {
  displayNumber: number;
}

/**
 * Single source of truth for ordering and sequential numbering (1..N)
 * across Naskah Soal, Kisi-Kisi, Kunci Jawaban, Kartu Soal, Word, PDF, and Excel.
 */
export function sortAndNumberQuestions(questions: Question[]): NumberedQuestion[] {
  const typeRank = new Map<QuestionType, number>(
    QUESTION_TYPE_ORDER.map((t, i) => [t, i])
  );
  const sorted = [...questions].sort((a, b) => {
    const ra = typeRank.get(a.type) ?? 99;
    const rb = typeRank.get(b.type) ?? 99;
    if (ra !== rb) return ra - rb;
    return (a.orderIndex ?? 0) - (b.orderIndex ?? 0);
  });
  return sorted.map((q, idx) => ({
    ...q,
    displayNumber: idx + 1,
  }));
}

export function groupNumberedByType(
  numbered: NumberedQuestion[]
): { type: QuestionType; items: NumberedQuestion[] }[] {
  return QUESTION_TYPE_ORDER.map((type) => ({
    type,
    items: numbered.filter((q) => q.type === type),
  })).filter((g) => g.items.length > 0);
}

export function formatAnswerKeyText(q: Question): string {
  switch (q.type) {
    case 'PG':
      return q.correctAnswer || '-';
    case 'PGK':
      return q.correctAnswers.length > 0 ? q.correctAnswers.join(', ') : '-';
    case 'BS':
      return q.bsAnswer || '-';
    case 'MENJODOHKAN':
      return q.matchingKeys.length > 0
        ? q.matchingKeys.map((k) => `${k.leftId}→${k.rightId}`).join('; ')
        : '-';
    case 'ISIAN': {
      const alts = q.shortAnswerAlternatives?.filter(Boolean) || [];
      return alts.length > 0
        ? `${q.shortAnswerKey || '-'} (Alternatif: ${alts.join(' / ')})`
        : q.shortAnswerKey || '-';
    }
    case 'URAIAN':
      return q.essayIdealAnswer || '-';
  }
}

export function formatScoringGuideText(q: Question): string {
  const w = Number(q.weight) || 0;
  switch (q.type) {
    case 'PG':
      return `Benar = ${w} skor; Salah / tidak dijawab = 0 skor.`;
    case 'PGK': {
      const n = Math.max(1, q.correctAnswers.length);
      return `Semua ${n} pilihan benar tepat = ${w} skor; Benar sebagian tanpa salah pilih = proporsional (${round1(
        w / n
      )} per pilihan benar); Salah / tidak dijawab = 0.`;
    }
    case 'BS':
      return `Benar = ${w} skor; Salah / tidak dijawab = 0 skor.`;
    case 'MENJODOHKAN': {
      const p = Math.max(1, q.matchingKeys.length);
      return `Setiap pasangan tepat = ${round1(w / p)} skor (maksimal ${w} skor untuk ${p} pasangan benar).`;
    }
    case 'ISIAN':
      return `Jawaban tepat / sesuai alternatif yang diterima = ${w} skor; Salah = 0 skor.`;
    case 'URAIAN': {
      if (q.essayRubric && q.essayRubric.length > 0) {
        return q.essayRubric
          .map((r) => `${r.kriteria} (maks. ${r.skorMaksimal}): ${r.deskriptor}`)
          .join(' | ');
      }
      return `Skor maksimal ${w} sesuai kelengkapan dan ketepatan unsur jawaban.`;
    }
  }
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function computeCompositionTotals(comp: CompositionConfig): {
  totalCount: number;
  totalWeight: number;
} {
  let totalCount = 0;
  let totalWeight = 0;
  for (const t of QUESTION_TYPE_ORDER) {
    const r = comp.rows[t];
    if (!r) continue;
    const c = Math.max(0, Number(r.count) || 0);
    const w = Math.max(0, Number(r.weightPerQuestion) || 0);
    totalCount += c;
    totalWeight += c * w;
  }
  return { totalCount, totalWeight: round1(totalWeight) };
}

export function normalizeCompositionToTarget(
  comp: CompositionConfig,
  target = 100
): CompositionConfig {
  const { totalWeight } = computeCompositionTotals(comp);
  const nextRows = { ...comp.rows };
  if (totalWeight <= 0) {
    const activeTypes = QUESTION_TYPE_ORDER.filter((t) => (nextRows[t]?.count || 0) > 0);
    const totalCount = activeTypes.reduce((acc, t) => acc + nextRows[t].count, 0);
    if (totalCount === 0) return comp;
    const perQ = round1(target / totalCount);
    for (const t of activeTypes) {
      const c = nextRows[t].count;
      nextRows[t] = { ...nextRows[t], weightPerQuestion: perQ, totalWeight: round1(c * perQ) };
    }
    return { ...comp, rows: nextRows, targetTotalScore: target };
  }

  const factor = target / totalWeight;
  let running = 0;
  const activeTypes = QUESTION_TYPE_ORDER.filter((t) => (nextRows[t]?.count || 0) > 0);
  activeTypes.forEach((t, idx) => {
    const row = nextRows[t];
    if (idx === activeTypes.length - 1) {
      const remaining = Math.max(0, round1(target - running));
      const perQ = row.count > 0 ? round1(remaining / row.count) : 0;
      nextRows[t] = {
        ...row,
        weightPerQuestion: perQ,
        totalWeight: round1(perQ * row.count),
      };
    } else {
      const scaledPerQ = Math.max(0.5, Math.round(row.weightPerQuestion * factor * 2) / 2);
      const tot = round1(scaledPerQ * row.count);
      running += tot;
      nextRows[t] = {
        ...row,
        weightPerQuestion: scaledPerQ,
        totalWeight: tot,
      };
    }
  });
  return { ...comp, rows: nextRows, targetTotalScore: target };
}

export function shuffleMatchingRight(q: Question): Question {
  if (q.type !== 'MENJODOHKAN' || q.matchingRight.length < 2) return q;
  const items = q.matchingRight.map((r) => ({ oldId: r.id, text: r.text }));
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  const mapOldToNew = new Map<string, string>();
  const newRight = items.map((item, idx) => {
    const newId = String.fromCharCode(65 + idx);
    mapOldToNew.set(item.oldId, newId);
    return { id: newId, text: item.text };
  });
  const newKeys = q.matchingKeys.map((k) => ({
    leftId: k.leftId,
    rightId: mapOldToNew.get(k.rightId) || k.rightId,
  }));
  return { ...q, matchingRight: newRight, matchingKeys: newKeys };
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatIndonesianDate(value: unknown): string {
  if (!value) return '-';
  let date: Date | null = null;
  if (typeof value === 'string') {
    date = new Date(value);
  } else if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'object' && value !== null && 'toDate' in value) {
    try {
      date = (value as { toDate: () => Date }).toDate();
    } catch {
      date = null;
    }
  } else if (typeof value === 'object' && value !== null && 'seconds' in value) {
    date = new Date(Number((value as { seconds: number }).seconds) * 1000);
  }
  if (!date || Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function formatShortDate(value: unknown): string {
  if (!value) return '-';
  let date: Date | null = null;
  if (typeof value === 'string') {
    date = new Date(value);
  } else if (typeof value === 'object' && value !== null && 'toDate' in value) {
    try {
      date = (value as { toDate: () => Date }).toDate();
    } catch {
      date = null;
    }
  } else if (typeof value === 'object' && value !== null && 'seconds' in value) {
    date = new Date(Number((value as { seconds: number }).seconds) * 1000);
  }
  if (!date || Number.isNaN(date.getTime())) return '-';
  return date.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function getTimestampMs(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'string') return new Date(value).getTime() || 0;
  if (typeof value === 'object' && value !== null && 'toMillis' in value) {
    try {
      return (value as { toMillis: () => number }).toMillis();
    } catch {
      return 0;
    }
  }
  if (typeof value === 'object' && value !== null && 'seconds' in value) {
    return Number((value as { seconds: number }).seconds) * 1000;
  }
  return 0;
}

export function slugifyFilename(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function createBlankQuestion(
  type: QuestionType,
  orderIndex: number,
  defaultWeight = 2,
  pgOptionCount: 4 | 5 = 4
): Omit<Question, 'id' | 'assessmentId' | 'ownerId' | 'createdAt' | 'updatedAt'> {
  const letters = pgOptionCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];
  return {
    type,
    orderIndex,
    stimulus: '',
    questionText: '',
    options:
      type === 'PG' || type === 'PGK'
        ? letters.map((k) => ({ key: k, text: '' }))
        : [],
    correctAnswer: type === 'PG' ? 'A' : '',
    correctAnswers: type === 'PGK' ? ['A', 'B'] : [],
    pgkVariant: 'pernyataan_benar',
    bsAnswer: 'Benar',
    matchingLeft:
      type === 'MENJODOHKAN'
        ? [
            { id: '1', text: '' },
            { id: '2', text: '' },
            { id: '3', text: '' },
            { id: '4', text: '' },
          ]
        : [],
    matchingRight:
      type === 'MENJODOHKAN'
        ? [
            { id: 'A', text: '' },
            { id: 'B', text: '' },
            { id: 'C', text: '' },
            { id: 'D', text: '' },
          ]
        : [],
    matchingKeys:
      type === 'MENJODOHKAN'
        ? [
            { leftId: '1', rightId: 'A' },
            { leftId: '2', rightId: 'B' },
            { leftId: '3', rightId: 'C' },
            { leftId: '4', rightId: 'D' },
          ]
        : [],
    shortAnswerKey: '',
    shortAnswerAlternatives: [],
    essayIdealAnswer: '',
    essayRubric:
      type === 'URAIAN'
        ? [
            {
              kriteria: 'Ketepatan konsep utama',
              skorMaksimal: Math.ceil(defaultWeight / 2),
              deskriptor: 'Menjelaskan konsep secara benar sesuai materi ajar.',
            },
            {
              kriteria: 'Kelengkapan alasan/langkah',
              skorMaksimal: Math.max(1, defaultWeight - Math.ceil(defaultWeight / 2)),
              deskriptor: 'Menyertakan contoh, bukti, atau langkah penyelesaian runtut.',
            },
          ]
        : [],
    tujuanPembelajaran: '',
    materi: '',
    indikatorSoal: '',
    cognitiveLevel: 'C2',
    difficulty: 'Sedang',
    weight: defaultWeight,
    sourceReference: '',
    explanation: '',
    locked: false,
    approved: false,
    validation: null,
  };
}
