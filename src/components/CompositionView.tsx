import { useState } from 'react';
import {
  ArrowRight,
  Loader2,
  Scale,
  SlidersHorizontal,
  Wand2,
} from 'lucide-react';
import {
  COGNITIVE_LEVELS,
  DIFFICULTY_LEVELS,
  PGK_VARIANT_LABELS,
  QUESTION_CHARACTERISTICS,
  QUESTION_TYPE_META,
  QUESTION_TYPE_ORDER,
} from '../constants';
import { recommendCompositionWithAI } from '../lib/api';
import {
  computeCompositionTotals,
  normalizeCompositionToTarget,
  round1,
} from '../lib/helpers';
import {
  Assessment,
  CognitiveLevel,
  CompositionConfig,
  DifficultyLevel,
  NavSection,
  PgkVariant,
  QualityConfig,
  QuestionType,
} from '../types';

interface CompositionViewProps {
  assessment: Assessment;
  readOnly: boolean;
  onChangeComposition: (next: CompositionConfig) => void;
  onChangeQuality: (next: QualityConfig) => void;
  onNavigate: (section: NavSection) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function CompositionView({
  assessment,
  readOnly,
  onChangeComposition,
  onChangeQuality,
  onNavigate,
  onNotify,
}: CompositionViewProps) {
  const comp = assessment.composition;
  const qual = assessment.quality;
  const [aiTargetTotal, setAiTargetTotal] = useState(
    assessment.identity.targetQuestionCount || 25
  );
  const [recommending, setRecommending] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);

  const { totalCount, totalWeight } = computeCompositionTotals(comp);
  const diffSum = DIFFICULTY_LEVELS.reduce(
    (s, d) => s + (Number(qual.difficultyPercent[d]) || 0),
    0
  );
  const cogSum = COGNITIVE_LEVELS.reduce(
    (s, c) => s + (Number(qual.cognitivePercent[c.code]) || 0),
    0
  );

  const updateRow = (
    type: QuestionType,
    field: 'count' | 'weightPerQuestion',
    rawVal: string
  ) => {
    const val = Math.max(0, Number(rawVal) || 0);
    const curr = comp.rows[type];
    const nextCount = field === 'count' ? Math.min(60, Math.round(val)) : curr.count;
    const nextWeight = field === 'weightPerQuestion' ? Math.min(100, val) : curr.weightPerQuestion;
    onChangeComposition({
      ...comp,
      mode: 'manual',
      rows: {
        ...comp.rows,
        [type]: {
          type,
          count: nextCount,
          weightPerQuestion: nextWeight,
          totalWeight: round1(nextCount * nextWeight),
        },
      },
    });
  };

  const handleRecommend = async () => {
    setRecommending(true);
    setAiNote(null);
    try {
      const res = await recommendCompositionWithAI({
        identity: assessment.identity,
        targetTotalQuestions: aiTargetTotal,
        analysisSummary: assessment.analysis?.ringkasanUmum,
        model: assessment.aiModel,
      });
      const nextRows = { ...comp.rows };
      for (const item of res.distribusi || []) {
        if (QUESTION_TYPE_ORDER.includes(item.type)) {
          const c = Math.max(0, Math.round(Number(item.count) || 0));
          const w = Math.max(0, Number(item.weightPerQuestion) || 0);
          nextRows[item.type] = {
            type: item.type,
            count: c,
            weightPerQuestion: w,
            totalWeight: round1(c * w),
          };
        }
      }
      const nextComp = normalizeCompositionToTarget(
        { ...comp, mode: 'otomatis', rows: nextRows },
        100
      );
      onChangeComposition(nextComp);
      setAiNote(res.alasan || 'Distribusi rekomendasi AI telah diterapkan.');
      onNotify('Rekomendasi komposisi soal dari AI berhasil diterapkan.', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal meminta rekomendasi komposisi AI.',
        'error'
      );
    } finally {
      setRecommending(false);
    }
  };

  const updateDiff = (level: DifficultyLevel, val: string) => {
    onChangeQuality({
      ...qual,
      difficultyPercent: {
        ...qual.difficultyPercent,
        [level]: Math.max(0, Math.min(100, Math.round(Number(val) || 0))),
      },
    });
  };

  const updateCog = (code: CognitiveLevel, val: string) => {
    onChangeQuality({
      ...qual,
      cognitivePercent: {
        ...qual.cognitivePercent,
        [code]: Math.max(0, Math.min(100, Math.round(Number(val) || 0))),
      },
    });
  };

  const toggleChar = (id: string) => {
    const exists = qual.characteristics.includes(id);
    onChangeQuality({
      ...qual,
      characteristics: exists
        ? qual.characteristics.filter((c) => c !== id)
        : [...qual.characteristics, id],
    });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">Langkah 5 & 6 · Proporsi & Kualitas Instrumen</p>
          <h1 className="font-display text-2xl font-semibold text-[#0B1F3A] mt-0.5">
            Komposisi & Kualitas Soal
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Tentukan jumlah, bobot nilai (skala 100), tingkat kesulitan, level kognitif Taksonomi
            Bloom Revisi, dan karakteristik soal.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('generator')}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1E40AF] rounded-lg hover:bg-[#1D4ED8] whitespace-nowrap shrink-0"
        >
          Lanjut: Generator AI
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Mode Switcher: Manual vs Otomatis AI */}
      <div className="bg-white border border-[#DCE3EC] rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#DCE3EC]">
          <div>
            <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
              Pengaturan 6 Bentuk Soal & Bobot Nilai
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pilih Mode Otomatis agar AI merekomendasikan distribusi, atau Mode Manual untuk
              menentukan sendiri setiap jenis soal.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start lg:self-auto">
            <button
              type="button"
              disabled={readOnly}
              onClick={() => onChangeComposition({ ...comp, mode: 'manual' })}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                comp.mode === 'manual'
                  ? 'bg-white text-[#0B1F3A] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Mode Manual
            </button>
            <button
              type="button"
              disabled={readOnly}
              onClick={() => onChangeComposition({ ...comp, mode: 'otomatis' })}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                comp.mode === 'otomatis'
                  ? 'bg-white text-[#0B1F3A] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Mode Otomatis (AI)
            </button>
          </div>
        </div>

        {comp.mode === 'otomatis' && (
          <div className="p-4 rounded-lg bg-[#EFF4FF] border border-[#BFDBFE] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs font-medium text-[#0B1F3A]">
                Target total soal:
              </label>
              <input
                type="number"
                min={6}
                max={60}
                value={aiTargetTotal}
                disabled={readOnly}
                onChange={(e) => setAiTargetTotal(Math.max(6, Math.min(60, Number(e.target.value) || 25)))}
                className="w-20 px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white border border-[#93C5FD] rounded-md"
              />
              <span className="text-xs text-slate-600">
                (Mapel: {assessment.identity.subject} · {assessment.identity.timeAllocation})
              </span>
            </div>
            <button
              type="button"
              disabled={recommending || readOnly}
              onClick={() => void handleRecommend()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132D52] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {recommending ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Menghitung...
                </>
              ) : (
                <>
                  <Wand2 className="w-3.5 h-3.5" />
                  Minta Rekomendasi AI
                </>
              )}
            </button>
          </div>
        )}

        {aiNote && (
          <p className="text-xs text-[#1E40AF] bg-[#F7F9FC] px-4 py-2.5 rounded-lg border border-[#DCE3EC]">
            Rasional AI: {aiNote}
          </p>
        )}

        {/* Interactive 6-Type Composition Table */}
        <div className="overflow-x-auto -mx-6 px-6">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DCE3EC] text-xs font-medium text-slate-500">
                <th className="py-3 pr-4">Jenis Soal</th>
                <th className="py-3 px-3 text-right w-32">Jumlah Soal</th>
                <th className="py-3 px-3 text-right w-36">Bobot / Soal</th>
                <th className="py-3 pl-3 text-right w-32">Subtotal Nilai</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {QUESTION_TYPE_ORDER.map((type) => {
                const meta = QUESTION_TYPE_META[type];
                const row = comp.rows[type] || {
                  type,
                  count: 0,
                  weightPerQuestion: 0,
                  totalWeight: 0,
                };
                const sub = round1(row.count * row.weightPerQuestion);
                return (
                  <tr key={type} className="hover:bg-[#F7F9FC]">
                    <td className="py-3.5 pr-4">
                      <p className="font-medium text-[#0B1F3A]">
                        {meta.roman}. {meta.label}
                      </p>
                      <p className="text-xs text-slate-500">{meta.description}</p>
                    </td>
                    <td className="py-3.5 px-3 text-right">
                      <input
                        type="number"
                        min={0}
                        max={60}
                        disabled={readOnly}
                        value={row.count}
                        onChange={(e) => updateRow(type, 'count', e.target.value)}
                        aria-label={`Jumlah ${meta.label}`}
                        className="w-24 text-right px-2.5 py-1.5 text-sm font-mono tabular-nums rounded-md border border-[#DCE3EC] focus:outline-none focus:border-[#1E40AF] disabled:bg-slate-50"
                      />
                    </td>
                    <td className="py-3.5 px-3 text-right">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.5"
                        disabled={readOnly}
                        value={row.weightPerQuestion}
                        onChange={(e) => updateRow(type, 'weightPerQuestion', e.target.value)}
                        aria-label={`Bobot ${meta.label}`}
                        className="w-24 text-right px-2.5 py-1.5 text-sm font-mono tabular-nums rounded-md border border-[#DCE3EC] focus:outline-none focus:border-[#1E40AF] disabled:bg-slate-50"
                      />
                    </td>
                    <td className="py-3.5 pl-3 text-right font-mono text-sm font-semibold tabular-nums text-slate-800">
                      {sub}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[#0B1F3A] bg-[#F7F9FC]">
                <td className="py-3.5 pr-4 font-semibold text-[#0B1F3A] text-sm">
                  TOTAL KESELURUHAN
                </td>
                <td className="py-3.5 px-3 text-right font-mono font-semibold tabular-nums text-[#0B1F3A]">
                  {totalCount} butir
                </td>
                <td className="py-3.5 px-3 text-right">
                  {!readOnly && Math.abs(totalWeight - 100) > 0.01 && totalCount > 0 && (
                    <button
                      type="button"
                      onClick={() => onChangeComposition(normalizeCompositionToTarget(comp, 100))}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#1E40AF] bg-white border border-[#93C5FD] rounded-md hover:bg-[#EFF4FF] whitespace-nowrap"
                    >
                      <Scale className="w-3.5 h-3.5" />
                      Sesuaikan ke 100
                    </button>
                  )}
                </td>
                <td
                  className={`py-3.5 pl-3 text-right font-mono font-bold tabular-nums text-base ${
                    Math.abs(totalWeight - 100) <= 0.01 ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {totalWeight}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {Math.abs(totalWeight - 100) > 0.01 && (
          <p className="text-xs text-amber-700">
            Total bobot saat ini adalah <strong className="font-mono tabular-nums">{totalWeight}</strong>. Anda dapat mengklik{' '}
            <strong>Sesuaikan ke 100</strong> agar total skor tepat 100 (atau tetap dikonversi ke skala 0–100 pada pedoman penskoran).
          </p>
        )}

        {/* Specific Type Options */}
        <div className="pt-5 border-t border-[#DCE3EC] grid grid-cols-1 md:grid-cols-3 gap-5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Jumlah Pilihan Jawaban PG
            </label>
            <select
              value={comp.pgOptionCount}
              disabled={readOnly}
              onChange={(e) =>
                onChangeComposition({
                  ...comp,
                  pgOptionCount: Number(e.target.value) === 5 ? 5 : 4,
                })
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE3EC] bg-white disabled:bg-slate-50"
            >
              <option value={4}>4 Pilihan (A, B, C, D — standar SMP)</option>
              <option value={5}>5 Pilihan (A, B, C, D, E)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Variasi Model PG Kompleks (PGK)
            </label>
            <select
              value={comp.pgkVariant}
              disabled={readOnly}
              onChange={(e) =>
                onChangeComposition({ ...comp, pgkVariant: e.target.value as PgkVariant })
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE3EC] bg-white disabled:bg-slate-50"
            >
              {Object.entries(PGK_VARIANT_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Jumlah Pasangan per Soal Menjodohkan
            </label>
            <input
              type="number"
              min={2}
              max={10}
              disabled={readOnly}
              value={comp.matchingPairCount}
              onChange={(e) =>
                onChangeComposition({
                  ...comp,
                  matchingPairCount: Math.max(2, Math.min(10, Number(e.target.value) || 4)),
                })
              }
              className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-[#DCE3EC] disabled:bg-slate-50"
            />
          </div>
        </div>
      </div>

      {/* Menu E: Pengaturan Kualitas Soal */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Tingkat Kesulitan */}
        <div className="bg-white border border-[#DCE3EC] rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-[#DCE3EC]">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-[#1E40AF]" />
              <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
                1. Tingkat Kesulitan (%)
              </h2>
            </div>
            <span
              className={`font-mono text-xs font-semibold tabular-nums ${
                diffSum === 100 ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              Total: {diffSum}%
            </span>
          </div>

          <div className="space-y-4">
            {DIFFICULTY_LEVELS.map((level) => {
              const v = qual.difficultyPercent[level] ?? 0;
              return (
                <div key={level}>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-medium text-slate-800">{level}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-400 font-mono tabular-nums">
                        ≈ {Math.round((v / 100) * totalCount)} soal
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        disabled={readOnly}
                        value={v}
                        onChange={(e) => updateDiff(level, e.target.value)}
                        className="w-16 text-right px-2 py-1 text-xs font-mono tabular-nums border border-[#DCE3EC] rounded-md"
                      />
                      <span className="text-slate-500">%</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    disabled={readOnly}
                    value={v}
                    onChange={(e) => updateDiff(level, e.target.value)}
                    className="w-full accent-[#0B1F3A]"
                  />
                </div>
              );
            })}
          </div>

          {!readOnly && (
            <div className="pt-2 flex flex-wrap gap-2 text-xs">
              <button
                type="button"
                onClick={() =>
                  onChangeQuality({
                    ...qual,
                    difficultyPercent: { Mudah: 30, Sedang: 50, Sulit: 20 },
                  })
                }
                className="px-2.5 py-1 border border-[#DCE3EC] rounded-md text-slate-600 hover:bg-slate-50"
              >
                Standar (30/50/20)
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeQuality({
                    ...qual,
                    difficultyPercent: { Mudah: 25, Sedang: 50, Sulit: 25 },
                  })
                }
                className="px-2.5 py-1 border border-[#DCE3EC] rounded-md text-slate-600 hover:bg-slate-50"
              >
                Seimbang (25/50/25)
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeQuality({
                    ...qual,
                    difficultyPercent: { Mudah: 20, Sedang: 45, Sulit: 35 },
                  })
                }
                className="px-2.5 py-1 border border-[#DCE3EC] rounded-md text-slate-600 hover:bg-slate-50"
              >
                HOTS (20/45/35)
              </button>
            </div>
          )}
        </div>

        {/* 2. Level Kognitif (Taksonomi Bloom Revisi) */}
        <div className="bg-white border border-[#DCE3EC] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#DCE3EC]">
            <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
              2. Level Kognitif (Bloom Revisi)
            </h2>
            <span
              className={`font-mono text-xs font-semibold tabular-nums ${
                cogSum === 100 ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              Total: {cogSum}%
            </span>
          </div>

          <div className="space-y-2.5">
            {COGNITIVE_LEVELS.map((c) => {
              const v = qual.cognitivePercent[c.code] ?? 0;
              return (
                <div key={c.code} className="flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0 flex-1">
                    <span className="font-mono font-semibold text-[#0B1F3A]">{c.code}</span>
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span className="text-slate-700">{c.label}</span>
                    <span className="ml-2 text-[11px] text-slate-400">({c.category})</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="w-24 h-2 bg-slate-100 rounded-full overflow-hidden hidden sm:block">
                      <div
                        className="h-full bg-[#1E40AF]"
                        style={{ width: `${Math.min(100, v)}%` }}
                      />
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      disabled={readOnly}
                      value={v}
                      onChange={(e) => updateCog(c.code, e.target.value)}
                      className="w-16 text-right px-2 py-1 font-mono tabular-nums border border-[#DCE3EC] rounded-md"
                    />
                    <span className="text-slate-500">%</span>
                  </div>
                </div>
              );
            })}
          </div>

          {!readOnly && (
            <div className="pt-2 flex flex-wrap gap-2 text-xs">
              <button
                type="button"
                onClick={() =>
                  onChangeQuality({
                    ...qual,
                    cognitivePercent: { C1: 10, C2: 20, C3: 30, C4: 25, C5: 10, C6: 5 },
                  })
                }
                className="px-2.5 py-1 border border-[#DCE3EC] rounded-md text-slate-600 hover:bg-slate-50"
              >
                Rekomendasi SMP (30/30/40)
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeQuality({
                    ...qual,
                    cognitivePercent: { C1: 15, C2: 25, C3: 30, C4: 20, C5: 10, C6: 0 },
                  })
                }
                className="px-2.5 py-1 border border-[#DCE3EC] rounded-md text-slate-600 hover:bg-slate-50"
              >
                Kelas VII (40/30/30)
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 3. Karakteristik Soal */}
      <div className="bg-white border border-[#DCE3EC] rounded-xl p-6">
        <div className="pb-3 border-b border-[#DCE3EC]">
          <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
            3. Karakteristik Soal (pilih satu atau lebih)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            AI akan mengintegrasikan karakteristik yang dicentang secara relevan dan tidak dipaksakan.
          </p>
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {QUESTION_CHARACTERISTICS.map((ch) => {
            const active = qual.characteristics.includes(ch.id);
            return (
              <label
                key={ch.id}
                className={`flex items-start gap-2.5 p-3 rounded-lg border text-xs cursor-pointer transition-colors ${
                  active
                    ? 'border-[#1E40AF] bg-[#EFF4FF] text-[#0B1F3A] font-medium'
                    : 'border-[#DCE3EC] bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={readOnly}
                  checked={active}
                  onChange={() => toggleChar(ch.id)}
                  className="mt-0.5 rounded border-slate-300 text-[#1E40AF] focus:ring-[#1E40AF]"
                />
                <span className="leading-snug">{ch.label}</span>
              </label>
            );
          })}
        </div>
      </div>
    </div>
  );
}
