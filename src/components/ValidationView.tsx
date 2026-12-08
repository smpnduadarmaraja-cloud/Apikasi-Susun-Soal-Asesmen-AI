import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { QUESTION_TYPE_META } from '../constants';
import { validateQuestionsWithAI } from '../lib/api';
import { formatShortDate, sortAndNumberQuestions } from '../lib/helpers';
import {
  Assessment,
  NavSection,
  Question,
  QuestionValidation,
  SourceMaterial,
  ValidationStatus,
  ValidationSummary,
} from '../types';

interface ValidationViewProps {
  assessment: Assessment;
  questions: Question[];
  selectedSources: SourceMaterial[];
  canValidate: boolean;
  onSaveValidationResults: (
    results: (QuestionValidation & { id: string })[],
    summary: ValidationSummary
  ) => Promise<void>;
  onOpenQuestionInEditor: (questionId: string) => void;
  onNavigate: (section: NavSection) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const CHECK_LABELS: { key: keyof QuestionValidation['checks']; label: string }[] = [
  { key: 'kesesuaianAtp', label: 'ATP/TP' },
  { key: 'kesesuaianMateri', label: 'Materi' },
  { key: 'kesesuaianIndikator', label: 'Indikator' },
  { key: 'ketepatanKunci', label: 'Kunci' },
  { key: 'kejelasanBahasa', label: 'Bahasa' },
  { key: 'bebasAmbiguitas', label: 'Non-ambigu' },
  { key: 'bebasDuplikasi', label: 'Non-duplikat' },
  { key: 'kesesuaianKesulitan', label: 'Kesulitan' },
  { key: 'kesesuaianKognitif', label: 'Bloom' },
];

export function ValidationView({
  assessment,
  questions,
  selectedSources,
  canValidate,
  onSaveValidationResults,
  onOpenQuestionInEditor,
  onNavigate,
  onNotify,
}: ValidationViewProps) {
  const [validating, setValidating] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | ValidationStatus | 'UNCHECKED'>('ALL');
  const [error, setError] = useState<string | null>(null);

  const numbered = useMemo(() => sortAndNumberQuestions(questions), [questions]);

  const counts = useMemo(() => {
    let sesuai = 0;
    let periksa = 0;
    let perbaiki = 0;
    let belum = 0;
    for (const q of numbered) {
      if (!q.validation) belum++;
      else if (q.validation.status === 'Sesuai') sesuai++;
      else if (q.validation.status === 'Perlu diperiksa') periksa++;
      else perbaiki++;
    }
    return { sesuai, periksa, perbaiki, belum };
  }, [numbered]);

  const filtered = useMemo(() => {
    if (statusFilter === 'ALL') return numbered;
    if (statusFilter === 'UNCHECKED') return numbered.filter((q) => !q.validation);
    return numbered.filter((q) => q.validation?.status === statusFilter);
  }, [numbered, statusFilter]);

  const handleRunValidation = async () => {
    if (questions.length === 0) {
      onNotify('Belum ada soal untuk divalidasi.', 'error');
      return;
    }
    setValidating(true);
    setError(null);
    try {
      const allResults: (QuestionValidation & { id: string })[] = [];
      const dupes: string[] = [];
      const summaries: string[] = [];
      let validatedAt = new Date().toISOString();

      // Batch by 25 questions for thorough accuracy
      for (let i = 0; i < numbered.length; i += 25) {
        const chunk = numbered.slice(i, i + 25);
        const res = await validateQuestionsWithAI({
          questions: chunk,
          identity: assessment.identity,
          sources: selectedSources
            .filter((s) => s.status === 'success')
            .map((s) => ({ fileName: s.fileName, extractedText: s.extractedText })),
          analysis: assessment.analysis,
          model: assessment.aiModel,
        });
        validatedAt = res.validatedAt;
        allResults.push(...res.results);
        if (res.duplikasiTerdeteksi?.length) dupes.push(...res.duplikasiTerdeteksi);
        if (res.ringkasan) summaries.push(res.ringkasan);
      }

      const sesuaiCount = allResults.filter((r) => r.status === 'Sesuai').length;
      const perluDiperiksaCount = allResults.filter((r) => r.status === 'Perlu diperiksa').length;
      const perluDiperbaikiCount = allResults.filter((r) => r.status === 'Perlu diperbaiki').length;

      const summary: ValidationSummary = {
        validatedAt,
        modelUsed: assessment.aiModel,
        totalChecked: allResults.length,
        sesuaiCount,
        perluDiperiksaCount,
        perluDiperbaikiCount,
        ringkasan: summaries.join(' ') || 'Validasi otomatis selesai.',
        duplikasiTerdeteksi: Array.from(new Set(dupes)),
      };

      await onSaveValidationResults(allResults, summary);
      onNotify('Laporan validasi 9 aspek berhasil diperbarui (soal tidak diubah otomatis).', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menjalankan validasi AI.';
      setError(msg);
      onNotify(msg, 'error');
    } finally {
      setValidating(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">Langkah 9 · Penjaminan Mutu Instrumen (9 Aspek)</p>
          <h1 className="font-display text-2xl font-semibold text-[#0B1F3A] mt-0.5">
            Validasi Soal Otomatis
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            AI memeriksa kesesuaian ATP, materi, indikator, kunci jawaban, bahasa, ambiguitas,
            duplikasi, kesulitan, dan level kognitif tanpa mengubah soal yang sudah disetujui.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {canValidate && (
            <button
              type="button"
              disabled={validating || questions.length === 0}
              onClick={() => void handleRunValidation()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132D52] disabled:opacity-50 whitespace-nowrap"
            >
              {validating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Memvalidasi {questions.length} soal...
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  Jalankan Validasi AI
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('kisikisi')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1E40AF] rounded-lg hover:bg-[#1D4ED8] whitespace-nowrap"
          >
            Lanjut: Kisi-Kisi
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* KPI summary */}
      <div className="bg-white border border-[#DCE3EC] rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[#DCE3EC]">
        <div className="p-5">
          <p className="text-xs text-slate-500">Sesuai</p>
          <p className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums mt-1">
            {counts.sesuai}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Perlu Diperiksa</p>
          <p className="font-mono text-2xl font-semibold text-amber-700 tabular-nums mt-1">
            {counts.periksa}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Perlu Diperbaiki</p>
          <p className="font-mono text-2xl font-semibold text-red-700 tabular-nums mt-1">
            {counts.perbaiki}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Belum Divalidasi</p>
          <p className="font-mono text-2xl font-semibold text-slate-700 tabular-nums mt-1">
            {counts.belum}
          </p>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-sm text-red-800">
          {error}
        </div>
      )}

      {assessment.validationSummary && (
        <div className="bg-white border border-[#DCE3EC] rounded-xl p-6 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-semibold text-[#0B1F3A] text-sm">Ringkasan Laporan Validasi</span>
            <span>
              Diperiksa {formatShortDate(assessment.validationSummary.validatedAt)} ·{' '}
              {assessment.validationSummary.modelUsed}
            </span>
          </div>
          <p className="text-sm text-slate-700 leading-relaxed">
            {assessment.validationSummary.ringkasan}
          </p>
          {assessment.validationSummary.duplikasiTerdeteksi?.length > 0 && (
            <div className="pt-2 border-t border-slate-100 text-xs text-amber-800">
              <strong>Potensi Duplikasi Terdeteksi:</strong>{' '}
              {assessment.validationSummary.duplikasiTerdeteksi.join(' · ')}
            </div>
          )}
        </div>
      )}

      {/* Filter buttons */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto w-fit max-w-full">
        {(
          [
            ['ALL', `Semua (${numbered.length})`],
            ['Sesuai', `Sesuai (${counts.sesuai})`],
            ['Perlu diperiksa', `Perlu diperiksa (${counts.periksa})`],
            ['Perlu diperbaiki', `Perlu diperbaiki (${counts.perbaiki})`],
            ['UNCHECKED', `Belum (${counts.belum})`],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            type="button"
            onClick={() => setStatusFilter(val)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
              statusFilter === val
                ? 'bg-white text-[#0B1F3A] shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Results list */}
      <div className="bg-white border border-[#DCE3EC] rounded-xl divide-y divide-[#DCE3EC]">
        {filtered.length === 0 ? (
          <p className="px-6 py-12 text-center text-sm text-slate-500">
            Tidak ada soal pada kategori filter ini.
          </p>
        ) : (
          filtered.map((q) => {
            const v = q.validation;
            return (
              <div key={q.id} className="p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-[#0B1F3A] tabular-nums">
                        Soal No. {q.displayNumber}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-600">{QUESTION_TYPE_META[q.type].label}</span>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-500">
                        {q.cognitiveLevel} / {q.difficulty}
                      </span>
                      {q.approved && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="text-emerald-700 font-medium">Sudah Disetujui</span>
                        </>
                      )}
                    </div>
                    <p className="text-sm text-slate-800 mt-1 line-clamp-2">{q.questionText}</p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {v ? (
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                          v.status === 'Sesuai'
                            ? 'text-emerald-700'
                            : v.status === 'Perlu diperiksa'
                            ? 'text-amber-700'
                            : 'text-red-700'
                        }`}
                      >
                        {v.status === 'Sesuai' && <CheckCircle2 className="w-4 h-4" />}
                        {v.status === 'Perlu diperiksa' && <AlertTriangle className="w-4 h-4" />}
                        {v.status === 'Perlu diperbaiki' && <AlertCircle className="w-4 h-4" />}
                        {v.status}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">Belum divalidasi</span>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenQuestionInEditor(q.id)}
                      className="text-xs font-medium text-[#1E40AF] hover:underline whitespace-nowrap"
                    >
                      Edit soal
                    </button>
                  </div>
                </div>

                {v && (
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                      {CHECK_LABELS.map((item) => {
                        const passed = v.checks?.[item.key] !== false;
                        return (
                          <span
                            key={item.key}
                            className={`inline-flex items-center gap-1 ${
                              passed ? 'text-slate-600' : 'text-red-700 font-semibold'
                            }`}
                          >
                            {passed ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <X className="w-3 h-3 text-red-600" />
                            )}
                            {item.label}
                          </span>
                        );
                      })}
                    </div>
                    <p className="text-xs text-slate-700">
                      <strong className="text-slate-900">Catatan:</strong> {v.catatan}
                    </p>
                    {v.saranPerbaikan && (
                      <p className="text-xs text-[#1E40AF]">
                        <strong>Saran perbaikan:</strong> {v.saranPerbaikan}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
