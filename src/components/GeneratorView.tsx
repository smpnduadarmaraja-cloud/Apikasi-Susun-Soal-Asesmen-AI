import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  QUESTION_CHARACTERISTICS,
  QUESTION_TYPE_META,
  QUESTION_TYPE_ORDER,
} from '../constants';
import { generateQuestionBatchWithAI } from '../lib/api';
import { batchCreateQuestions, batchDeleteQuestions } from '../lib/db';
import {
  computeCompositionTotals,
  sortAndNumberQuestions,
} from '../lib/helpers';
import {
  Assessment,
  NavSection,
  Question,
  QuestionType,
  SourceMaterial,
  UserProfile,
} from '../types';

interface GeneratorViewProps {
  profile: UserProfile;
  assessment: Assessment;
  selectedSources: SourceMaterial[];
  questions: Question[];
  readOnly: boolean;
  onQuestionsReplaced: (nextQuestions: Question[], status?: Assessment['status']) => Promise<void>;
  onNavigate: (section: NavSection) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function GeneratorView({
  profile,
  assessment,
  selectedSources,
  questions,
  readOnly,
  onQuestionsReplaced,
  onNavigate,
  onNotify,
}: GeneratorViewProps) {
  const [generating, setGenerating] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [selectedIdsForRegen, setSelectedIdsForRegen] = useState<string[]>([]);
  const [regenSingleType, setRegenSingleType] = useState<QuestionType>('PG');

  const validSources = useMemo(
    () => selectedSources.filter((s) => s.status === 'success' && s.extractedText.trim().length > 0),
    [selectedSources]
  );

  const numbered = useMemo(() => sortAndNumberQuestions(questions), [questions]);
  const { totalCount, totalWeight } = computeCompositionTotals(assessment.composition);

  const lockedOrApprovedCount = questions.filter((q) => q.locked || q.approved).length;
  const charLabels = assessment.quality.characteristics
    .map((id) => QUESTION_CHARACTERISTICS.find((c) => c.id === id)?.label || id)
    .join(', ');

  const sourcePayload = validSources.map((s) => ({
    fileName: s.fileName,
    extractedText: s.extractedText,
  }));

  const runGenerateTypes = async (
    typesToGenerate: QuestionType[],
    mode: 'replace_unlocked' | 'fill_missing'
  ) => {
    if (validSources.length === 0) {
      setError('Unggah dan pilih minimal satu sumber materi yang terbaca terlebih dahulu.');
      return;
    }
    const activeTypes = typesToGenerate.filter(
      (t) => (assessment.composition.rows[t]?.count || 0) > 0
    );
    if (activeTypes.length === 0) {
      setError('Pastikan jumlah soal pada komposisi minimal 1 butir.');
      return;
    }

    setGenerating(true);
    setError(null);
    setProgressPct(5);

    let workingQuestions = [...questions];
    let savedAnyBatch = false;
    let fallbackUsedCount = 0;
    const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

    try {
      const existingTexts = workingQuestions.map((q) => q.questionText).filter(Boolean);

      for (let i = 0; i < activeTypes.length; i++) {
        const type = activeTypes[i];
        const row = assessment.composition.rows[type];
        const targetQty = row.count;
        const meta = QUESTION_TYPE_META[type];

        const protectedOfType = workingQuestions.filter(
          (q) => q.type === type && (q.locked || q.approved)
        );
        const removableOfType = workingQuestions.filter(
          (q) => q.type === type && !q.locked && !q.approved
        );

        const keptOfType =
          mode === 'fill_missing' ? [...protectedOfType, ...removableOfType] : protectedOfType;
        const needed = Math.max(0, targetQty - keptOfType.length);

        setProgressText(
          `Menyusun ${meta.label} (${needed} butir baru${
            keptOfType.length > 0 ? `, mempertahankan ${keptOfType.length} soal` : ''
          })... [${i + 1}/${activeTypes.length}]`
        );
        setProgressPct(Math.round(((i + 0.25) / activeTypes.length) * 90));

        if (needed === 0) {
          if (mode === 'replace_unlocked' && removableOfType.length > 0) {
            await batchDeleteQuestions(
              assessment.id,
              removableOfType.map((r) => r.id)
            );
            workingQuestions = workingQuestions.filter(
              (q) => !removableOfType.some((r) => r.id === q.id)
            );
          }
          continue;
        }

        // Chunk large batches (> 12 questions) so responses remain thorough & never truncate
        const generatedRaw: Omit<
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
        >[] = [];

        let remaining = needed;
        const maxPerChunk = type === 'URAIAN' || type === 'MENJODOHKAN' ? 6 : 15;
        while (remaining > 0) {
          if (savedAnyBatch || generatedRaw.length > 0) {
            await pause(1_200);
          }
          const chunkQty = Math.min(remaining, maxPerChunk);
          const batchRes = await generateQuestionBatchWithAI(
            {
              questionType: type,
              count: chunkQty,
              weightPerQuestion: row.weightPerQuestion,
              pgOptionCount: assessment.composition.pgOptionCount,
              pgkVariant: assessment.composition.pgkVariant,
              matchingPairCount: assessment.composition.matchingPairCount,
              identity: assessment.identity,
              sources: sourcePayload,
              analysis: assessment.analysis,
              quality: assessment.quality,
              existingQuestionTexts: [
                ...existingTexts,
                ...generatedRaw.map((g) => g.questionText),
              ],
              model: assessment.aiModel,
            },
            {
              onWait: (sec) => {
                setProgressText(
                  `Antrean AI sedang padat. Mengantre ulang otomatis untuk ${meta.label} dalam ${sec} detik...`
                );
              },
              onFallback: () => {
                fallbackUsedCount++;
              },
            }
          );
          generatedRaw.push(...batchRes);
          remaining -= chunkQty;
        }

        // Remove old unlocked questions of this type only AFTER AI succeeds
        if (mode === 'replace_unlocked' && removableOfType.length > 0) {
          await batchDeleteQuestions(
            assessment.id,
            removableOfType.map((r) => r.id)
          );
          workingQuestions = workingQuestions.filter(
            (q) => !removableOfType.some((r) => r.id === q.id)
          );
        }

        const startIdx =
          keptOfType.reduce((max, q) => Math.max(max, q.orderIndex ?? 0), -1) + 1;
        const created = await batchCreateQuestions(
          assessment.id,
          profile.uid,
          generatedRaw.map((g, idx) => ({
            ...g,
            orderIndex: startIdx + idx,
            locked: false,
            approved: false,
            validation: null,
          }))
        );
        workingQuestions = [...workingQuestions, ...created];
        savedAnyBatch = true;
        created.forEach((c) => existingTexts.push(c.questionText));
        setProgressPct(Math.round(((i + 1) / activeTypes.length) * 95));
      }

      await onQuestionsReplaced(workingQuestions, 'generated');
      setProgressPct(100);
      setProgressText('Seluruh soal berhasil disusun dan disimpan otomatis.');
      onNotify(
        fallbackUsedCount > 0
          ? `Berhasil menyusun soal (total ${workingQuestions.length} butir). Sebagian dialihkan otomatis ke model cadangan saat antrean padat.`
          : `Berhasil menyusun soal. Total saat ini: ${workingQuestions.length} butir.`,
        'success'
      );
    } catch (err) {
      if (savedAnyBatch) {
        await onQuestionsReplaced(workingQuestions, 'generated');
      }
      const rawMsg = err instanceof Error ? err.message : 'Gagal menghasilkan soal dengan AI.';
      const msg = savedAnyBatch
        ? `${rawMsg} Soal jenis sebelumnya sudah tersimpan aman—klik "Lengkapi Soal yang Kurang" untuk melanjutkan.`
        : rawMsg;
      setError(msg);
      onNotify(msg, 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleRegenerateSelected = async () => {
    const targets = questions.filter(
      (q) => selectedIdsForRegen.includes(q.id) && !q.locked && !q.approved
    );
    if (targets.length === 0) {
      onNotify(
        'Pilih minimal satu soal yang tidak terkunci dan belum disetujui untuk dibuat ulang.',
        'error'
      );
      return;
    }
    if (validSources.length === 0) {
      setError('Pilih minimal satu sumber materi terlebih dahulu.');
      return;
    }

    setGenerating(true);
    setError(null);
    let working = [...questions];
    let savedAny = false;
    const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
    try {
      const byType = new Map<QuestionType, Question[]>();
      targets.forEach((t) => {
        byType.set(t.type, [...(byType.get(t.type) || []), t]);
      });

      const entries = Array.from(byType.entries());
      for (let i = 0; i < entries.length; i++) {
        if (i > 0) await pause(1_200);
        const [type, list] = entries[i];
        setProgressText(
          `Membuat ulang ${list.length} soal ${QUESTION_TYPE_META[type].label} terpilih...`
        );
        setProgressPct(Math.round(((i + 0.5) / entries.length) * 90));
        const row = assessment.composition.rows[type];
        const generated = await generateQuestionBatchWithAI(
          {
            questionType: type,
            count: list.length,
            weightPerQuestion: list[0].weight || row?.weightPerQuestion || 2,
            pgOptionCount: assessment.composition.pgOptionCount,
            pgkVariant: assessment.composition.pgkVariant,
            matchingPairCount: assessment.composition.matchingPairCount,
            identity: assessment.identity,
            sources: sourcePayload,
            analysis: assessment.analysis,
            quality: assessment.quality,
            existingQuestionTexts: working.map((q) => q.questionText),
            model: assessment.aiModel,
          },
          {
            onWait: (sec) => {
              setProgressText(
                `Antrean AI sedang padat. Mencoba ulang otomatis dalam ${sec} detik...`
              );
            },
          }
        );

        await batchDeleteQuestions(
          assessment.id,
          list.map((l) => l.id)
        );
        const created = await batchCreateQuestions(
          assessment.id,
          profile.uid,
          generated.map((g, idx) => ({
            ...g,
            weight: list[idx]?.weight ?? g.weight,
            orderIndex: list[idx]?.orderIndex ?? idx,
            locked: false,
            approved: false,
            validation: null,
          }))
        );
        const removedSet = new Set(list.map((l) => l.id));
        working = [...working.filter((q) => !removedSet.has(q.id)), ...created];
        savedAny = true;
      }

      await onQuestionsReplaced(working, 'generated');
      setSelectedIdsForRegen([]);
      setProgressPct(100);
      onNotify(`${targets.length} soal terpilih berhasil dibuat ulang.`, 'success');
    } catch (err) {
      if (savedAny) {
        await onQuestionsReplaced(working, 'generated');
      }
      const msg = err instanceof Error ? err.message : 'Gagal membuat ulang soal terpilih.';
      setError(msg);
      onNotify(msg, 'error');
    } finally {
      setGenerating(false);
    }
  };

  const readinessChecks = [
    {
      label: 'Identitas asesmen & mata pelajaran',
      ok: Boolean(assessment.identity.subject && assessment.identity.grade),
      detail: `${assessment.identity.subject || 'Belum diisi'} · Kelas ${assessment.identity.grade} / ${assessment.identity.semester}`,
      goto: 'identitas' as NavSection,
    },
    {
      label: 'Dokumen sumber materi terbaca',
      ok: validSources.length > 0,
      detail:
        validSources.length > 0
          ? `${validSources.length} dokumen terpilih`
          : 'Wajib pilih minimal 1 dokumen',
      goto: 'sumber' as NavSection,
    },
    {
      label: 'Analisis ATP & materi oleh AI',
      ok: Boolean(assessment.analysis),
      detail: assessment.analysis
        ? `${assessment.analysis.tujuanPembelajaran.length} TP · ${assessment.analysis.indikatorPembelajaran.length} indikator`
        : 'Disarankan analisis dulu agar lebih presisi',
      goto: 'analisis' as NavSection,
    },
    {
      label: 'Komposisi 6 bentuk & total nilai',
      ok: totalCount > 0,
      detail: `${totalCount} butir target · Total bobot ${totalWeight}`,
      goto: 'komposisi' as NavSection,
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">Langkah 7 · Penyusunan Otomatis Berbasis Sumber</p>
          <h1 className="font-display text-2xl font-semibold text-[#0B1F3A] mt-0.5">
            Generator Soal AI
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Menghasilkan keenam bentuk soal secara konsisten dari dokumen ATP dan materi yang
            diunggah tanpa mengubah soal yang dikunci atau disetujui.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('editor')}
          disabled={questions.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132D52] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          Buka Editor Soal ({questions.length})
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Readiness Checklist */}
      <div className="bg-white border border-[#DCE3EC] rounded-xl divide-y divide-[#DCE3EC]">
        <div className="px-6 py-4 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
            Ringkasan Kesiapan Bahan & Parameter
          </h2>
          <span className="text-xs text-slate-500 font-mono">
            Model: {assessment.aiModel}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#DCE3EC]">
          {readinessChecks.slice(0, 2).map((c, i) => (
            <ReadinessRow key={i} {...c} onGoto={onNavigate} />
          ))}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#DCE3EC]">
          {readinessChecks.slice(2, 4).map((c, i) => (
            <ReadinessRow key={i} {...c} onGoto={onNavigate} />
          ))}
        </div>
        <div className="px-6 py-3.5 bg-[#F7F9FC] text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
          <span>
            Kesulitan: Mudah {assessment.quality.difficultyPercent.Mudah}% · Sedang{' '}
            {assessment.quality.difficultyPercent.Sedang}% · Sulit{' '}
            {assessment.quality.difficultyPercent.Sulit}%
          </span>
          <span aria-hidden="true">|</span>
          <span>Karakteristik: {charLabels || 'Standar'}</span>
        </div>
      </div>

      {/* Primary Generate Action Card */}
      <div className="bg-[#0B1F3A] text-white rounded-xl p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="max-w-2xl">
          <p className="text-xs text-[#D4AF5A] font-medium mb-1">
            Enam Bentuk Soal dalam Satu Proses
          </p>
          <h2 className="font-display text-xl font-semibold text-white">
            GENERATE SOAL DENGAN AI
          </h2>
          <p className="text-xs sm:text-sm text-slate-200 mt-1.5 leading-relaxed">
            Menyusun {totalCount} butir soal (PG, PGK, Benar-Salah, Menjodohkan, Isian Singkat, dan
            Uraian) lengkap dengan stimulus relevan, indikator, kunci jawaban, pembahasan, dan
            rubrik penskoran.
            {lockedOrApprovedCount > 0 && (
              <>
                {' '}
                Sebanyak <strong>{lockedOrApprovedCount} soal terkunci/disetujui</strong> tetap
                aman dan tidak akan diubah.
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {!readOnly && questions.length > 0 && questions.length < totalCount && (
            <button
              type="button"
              disabled={generating || validSources.length === 0}
              onClick={() => void runGenerateTypes(QUESTION_TYPE_ORDER, 'fill_missing')}
              className="px-4 py-3 text-xs font-medium text-white border border-white/30 rounded-lg hover:bg-white/10 disabled:opacity-50 whitespace-nowrap"
            >
              Lengkapi Kekurangan ({Math.max(0, totalCount - questions.length)})
            </button>
          )}
          <button
            type="button"
            disabled={generating || validSources.length === 0 || totalCount === 0 || readOnly}
            onClick={() => void runGenerateTypes(QUESTION_TYPE_ORDER, 'replace_unlocked')}
            className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-[#0B1F3A] bg-[#D4AF5A] hover:bg-[#E0BE6F] rounded-lg disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Sedang Menyusun...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                {questions.length > 0 ? 'Generate Ulang Seluruh Soal' : 'GENERATE SOAL DENGAN AI'}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Progress & Errors */}
      {(generating || progressPct > 0) && (
        <div className="bg-white border border-[#DCE3EC] rounded-xl p-5 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#0B1F3A]">{progressText}</span>
            <span className="font-mono tabular-nums text-slate-600">{progressPct}%</span>
          </div>
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#1E40AF] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-sm text-red-800 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Regeneration Options: Per Type & Selected Questions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-[#DCE3EC] rounded-xl p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-[#0B1F3A] pb-3 border-b border-[#DCE3EC]">
            Generate Ulang Satu Jenis Soal
          </h3>
          <p className="text-xs text-slate-500">
            Menyusun ulang hanya satu bentuk soal tertentu tanpa menyentuh lima bentuk soal lainnya
            atau soal yang sudah dikunci/disetujui.
          </p>
          <div className="space-y-3">
            <select
              value={regenSingleType}
              disabled={generating || readOnly}
              onChange={(e) => setRegenSingleType(e.target.value as QuestionType)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE3EC] bg-white"
            >
              {QUESTION_TYPE_ORDER.map((t) => {
                const target = assessment.composition.rows[t]?.count || 0;
                const current = questions.filter((q) => q.type === t).length;
                return (
                  <option key={t} value={t}>
                    {QUESTION_TYPE_META[t].roman}. {QUESTION_TYPE_META[t].label} (Aktual: {current} / Target: {target})
                  </option>
                );
              })}
            </select>
            <button
              type="button"
              disabled={generating || validSources.length === 0 || readOnly}
              onClick={() => void runGenerateTypes([regenSingleType], 'replace_unlocked')}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-[#1E40AF] rounded-lg hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Generate Ulang {QUESTION_TYPE_META[regenSingleType].label}
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-[#DCE3EC] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#DCE3EC]">
            <div>
              <h3 className="font-display text-base font-semibold text-[#0B1F3A]">
                Generate Ulang Soal Pilihan
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Centang nomor soal tertentu yang ingin diganti dengan soal baru oleh AI.
              </p>
            </div>
            <button
              type="button"
              disabled={generating || selectedIdsForRegen.length === 0 || readOnly}
              onClick={() => void handleRegenerateSelected()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132D52] disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Ulang ({selectedIdsForRegen.length})
            </button>
          </div>

          {numbered.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              Belum ada soal yang dihasilkan. Jalankan tombol utama di atas untuk memulai.
            </p>
          ) : (
            <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 pr-1">
              {numbered.map((q) => {
                const isProtected = q.locked || q.approved;
                const checked = selectedIdsForRegen.includes(q.id);
                return (
                  <label
                    key={q.id}
                    className={`flex items-start gap-3 py-2 text-xs ${
                      isProtected ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:bg-[#F7F9FC]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={isProtected || readOnly}
                      checked={checked}
                      onChange={() =>
                        setSelectedIdsForRegen((prev) =>
                          prev.includes(q.id) ? prev.filter((id) => id !== q.id) : [...prev, q.id]
                        )
                      }
                      className="mt-0.5 rounded border-slate-300 text-[#1E40AF]"
                    />
                    <span className="font-mono font-semibold text-[#0B1F3A] w-7 shrink-0 tabular-nums">
                      #{q.displayNumber}
                    </span>
                    <span className="text-slate-500 w-12 shrink-0">
                      {QUESTION_TYPE_META[q.type].shortLabel}
                    </span>
                    <span className="text-slate-700 truncate flex-1">{q.questionText || '(Kosong)'}</span>
                    {isProtected && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 shrink-0">
                        <Lock className="w-3 h-3" />
                        {q.approved ? 'Disetujui' : 'Terkunci'}
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ReadinessRow({
  label,
  ok,
  detail,
  goto,
  onGoto,
}: {
  label: string;
  ok: boolean;
  detail: string;
  goto: NavSection;
  onGoto: (s: NavSection) => void;
}) {
  return (
    <div className="px-6 py-4 flex items-center justify-between gap-4">
      <div className="flex items-start gap-3 min-w-0">
        {ok ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
        ) : (
          <AlertCircle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
        )}
        <div className="min-w-0">
          <p className="text-sm font-medium text-[#0B1F3A]">{label}</p>
          <p className="text-xs text-slate-500 truncate mt-0.5">{detail}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => onGoto(goto)}
        className="text-xs font-medium text-[#1E40AF] hover:underline whitespace-nowrap shrink-0"
      >
        Ubah
      </button>
    </div>
  );
}
