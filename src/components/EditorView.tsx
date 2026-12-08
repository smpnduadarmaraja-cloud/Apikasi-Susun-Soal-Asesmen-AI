import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Shuffle,
  Trash2,
  Unlock,
  Wand2,
  X,
} from 'lucide-react';
import {
  COGNITIVE_LEVELS,
  DIFFICULTY_LEVELS,
  PGK_VARIANT_LABELS,
  QUESTION_TYPE_META,
  QUESTION_TYPE_ORDER,
} from '../constants';
import { improveQuestionWithAI } from '../lib/api';
import {
  createBlankQuestion,
  shuffleMatchingRight,
  sortAndNumberQuestions,
} from '../lib/helpers';
import {
  Assessment,
  CognitiveLevel,
  DifficultyLevel,
  NavSection,
  PgkVariant,
  Question,
  QuestionType,
  SourceMaterial,
} from '../types';

interface EditorViewProps {
  assessment: Assessment;
  questions: Question[];
  selectedSources: SourceMaterial[];
  focusQuestionId: string | null;
  readOnly: boolean;
  onAddQuestion: (
    blank: Omit<Question, 'id' | 'assessmentId' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<Question | null>;
  onUpdateQuestion: (updated: Question) => Promise<void>;
  onDeleteQuestion: (id: string) => Promise<void>;
  onMoveQuestion: (id: string, direction: 'up' | 'down') => Promise<void>;
  onNavigate: (section: NavSection) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function EditorView({
  assessment,
  questions,
  selectedSources,
  focusQuestionId,
  readOnly,
  onAddQuestion,
  onUpdateQuestion,
  onDeleteQuestion,
  onMoveQuestion,
  onNavigate,
  onNotify,
}: EditorViewProps) {
  const numbered = useMemo(() => sortAndNumberQuestions(questions), [questions]);
  const [filterType, setFilterType] = useState<'ALL' | QuestionType>('ALL');
  const [activeId, setActiveId] = useState<string | null>(focusQuestionId || numbered[0]?.id || null);
  const [draft, setDraft] = useState<Question | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newType, setNewType] = useState<QuestionType>('PG');

  // AI improvement preview modal (never silently overwrites approved questions!)
  const [aiBusy, setAiBusy] = useState(false);
  const [aiInstruction, setAiInstruction] = useState('');
  const [aiSuggestion, setAiSuggestion] = useState<
    (Partial<Question> & { catatanPerubahan?: string }) | null
  >(null);

  useEffect(() => {
    if (focusQuestionId && questions.some((q) => q.id === focusQuestionId)) {
      setActiveId(focusQuestionId);
    }
  }, [focusQuestionId, questions]);

  const filtered = useMemo(
    () => (filterType === 'ALL' ? numbered : numbered.filter((q) => q.type === filterType)),
    [numbered, filterType]
  );

  useEffect(() => {
    if (!activeId && filtered[0]) {
      setActiveId(filtered[0].id);
    } else if (activeId && !questions.some((q) => q.id === activeId)) {
      setActiveId(filtered[0]?.id || numbered[0]?.id || null);
    }
  }, [activeId, filtered, numbered, questions]);

  const activeQuestion = useMemo(
    () => numbered.find((q) => q.id === activeId) || null,
    [numbered, activeId]
  );

  useEffect(() => {
    if (activeQuestion) {
      setDraft({ ...activeQuestion });
      setDirty(false);
      setAiSuggestion(null);
    } else {
      setDraft(null);
      setDirty(false);
    }
  }, [activeQuestion?.id]);

  // Debounced autosave when editing
  useEffect(() => {
    if (!dirty || !draft || readOnly) return;
    const timer = setTimeout(() => {
      void persistDraft(draft, true);
    }, 1500);
    return () => clearTimeout(timer);
  }, [draft, dirty]);

  const persistDraft = async (q: Question, silent = false) => {
    setSaving(true);
    try {
      await onUpdateQuestion(q);
      setDirty(false);
      if (!silent) onNotify('Perubahan soal berhasil disimpan.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan soal.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const patchDraft = (patch: Partial<Question>) => {
    setDraft((prev) => {
      if (!prev) return prev;
      setDirty(true);
      return { ...prev, ...patch };
    });
  };

  const handleAddManual = async () => {
    const ofType = questions.filter((q) => q.type === newType);
    const maxOrder = ofType.reduce((m, q) => Math.max(m, q.orderIndex ?? 0), -1);
    const defaultW = assessment.composition.rows[newType]?.weightPerQuestion || 2;
    const blank = createBlankQuestion(
      newType,
      maxOrder + 1,
      defaultW,
      assessment.composition.pgOptionCount
    );
    const created = await onAddQuestion(blank);
    if (created) {
      setFilterType('ALL');
      setActiveId(created.id);
    }
  };

  const handleAskAi = async (mode: 'improve' | 'alternative') => {
    if (!draft) return;
    setAiBusy(true);
    try {
      const suggestion = await improveQuestionWithAI({
        mode,
        instruction: aiInstruction,
        question: draft,
        identity: assessment.identity,
        sources: selectedSources
          .filter((s) => s.status === 'success')
          .map((s) => ({ fileName: s.fileName, extractedText: s.extractedText })),
        model: assessment.aiModel,
      });
      setAiSuggestion(suggestion);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal meminta bantuan AI.', 'error');
    } finally {
      setAiBusy(false);
    }
  };

  const applyAiSuggestion = async () => {
    if (!draft || !aiSuggestion) return;
    const merged: Question = {
      ...draft,
      stimulus: aiSuggestion.stimulus ?? draft.stimulus,
      questionText: aiSuggestion.questionText ?? draft.questionText,
      options:
        Array.isArray(aiSuggestion.options) && aiSuggestion.options.length > 0
          ? aiSuggestion.options
          : draft.options,
      correctAnswer: aiSuggestion.correctAnswer || draft.correctAnswer,
      correctAnswers:
        Array.isArray(aiSuggestion.correctAnswers) && aiSuggestion.correctAnswers.length > 0
          ? aiSuggestion.correctAnswers
          : draft.correctAnswers,
      bsAnswer:
        aiSuggestion.bsAnswer === 'Salah'
          ? 'Salah'
          : aiSuggestion.bsAnswer === 'Benar'
          ? 'Benar'
          : draft.bsAnswer,
      matchingLeft:
        Array.isArray(aiSuggestion.matchingLeft) && aiSuggestion.matchingLeft.length > 0
          ? aiSuggestion.matchingLeft
          : draft.matchingLeft,
      matchingRight:
        Array.isArray(aiSuggestion.matchingRight) && aiSuggestion.matchingRight.length > 0
          ? aiSuggestion.matchingRight
          : draft.matchingRight,
      matchingKeys:
        Array.isArray(aiSuggestion.matchingKeys) && aiSuggestion.matchingKeys.length > 0
          ? aiSuggestion.matchingKeys
          : draft.matchingKeys,
      shortAnswerKey: aiSuggestion.shortAnswerKey ?? draft.shortAnswerKey,
      shortAnswerAlternatives: Array.isArray(aiSuggestion.shortAnswerAlternatives)
        ? aiSuggestion.shortAnswerAlternatives
        : draft.shortAnswerAlternatives,
      essayIdealAnswer: aiSuggestion.essayIdealAnswer ?? draft.essayIdealAnswer,
      essayRubric:
        Array.isArray(aiSuggestion.essayRubric) && aiSuggestion.essayRubric.length > 0
          ? aiSuggestion.essayRubric
          : draft.essayRubric,
      tujuanPembelajaran: aiSuggestion.tujuanPembelajaran || draft.tujuanPembelajaran,
      materi: aiSuggestion.materi || draft.materi,
      indikatorSoal: aiSuggestion.indikatorSoal || draft.indikatorSoal,
      cognitiveLevel: (['C1', 'C2', 'C3', 'C4', 'C5', 'C6'].includes(
        String(aiSuggestion.cognitiveLevel)
      )
        ? aiSuggestion.cognitiveLevel
        : draft.cognitiveLevel) as CognitiveLevel,
      difficulty: (['Mudah', 'Sedang', 'Sulit'].includes(String(aiSuggestion.difficulty))
        ? aiSuggestion.difficulty
        : draft.difficulty) as DifficultyLevel,
      explanation: aiSuggestion.explanation ?? draft.explanation,
      sourceReference: aiSuggestion.sourceReference || draft.sourceReference,
    };
    setDraft(merged);
    setAiSuggestion(null);
    await persistDraft(merged, false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">Langkah 8 · Kurasi & Penyuntingan Butir</p>
          <h1 className="font-display text-2xl font-semibold text-[#0B1F3A] mt-0.5">
            Editor Soal ({questions.length} Butir)
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Sunting rumusan soal, opsi, kunci, rubrik, urutan, kunci pelindung, atau minta AI
            membuat alternatif.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!readOnly && (
            <>
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as QuestionType)}
                className="px-2.5 py-2 text-xs bg-white border border-[#DCE3EC] rounded-lg"
              >
                {QUESTION_TYPE_ORDER.map((t) => (
                  <option key={t} value={t}>
                    + {QUESTION_TYPE_META[t].label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void handleAddManual()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0B1F3A] bg-white border border-[#DCE3EC] rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Manual
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => onNavigate('validasi')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E40AF] rounded-lg hover:bg-[#1D4ED8] whitespace-nowrap"
          >
            Validasi Soal AI
          </button>
        </div>
      </div>

      {/* Interactive Filter Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
        <button
          type="button"
          onClick={() => setFilterType('ALL')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
            filterType === 'ALL' ? 'bg-white text-[#0B1F3A] shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Semua ({questions.length})
        </button>
        {QUESTION_TYPE_ORDER.map((t) => {
          const count = questions.filter((q) => q.type === t).length;
          return (
            <button
              key={t}
              type="button"
              onClick={() => setFilterType(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                filterType === t
                  ? 'bg-white text-[#0B1F3A] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {QUESTION_TYPE_META[t].shortLabel} ({count})
            </button>
          );
        })}
      </div>

      {questions.length === 0 ? (
        <div className="bg-white border border-[#DCE3EC] rounded-xl px-6 py-16 text-center">
          <p className="text-sm font-medium text-slate-700">Belum ada soal untuk disunting</p>
          <p className="text-xs text-slate-500 mt-1 mb-5">
            Jalankan Generator Soal AI atau klik Tambah Manual di kanan atas.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('generator')}
            className="px-4 py-2 text-xs font-medium text-white bg-[#1E40AF] rounded-lg hover:bg-[#1D4ED8]"
          >
            Ke Generator Soal AI
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left compact numbered list */}
          <div className="lg:col-span-4 bg-white border border-[#DCE3EC] rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-[#F7F9FC] border-b border-[#DCE3EC] text-xs font-medium text-slate-600">
              Daftar Butir ({filtered.length})
            </div>
            <div className="max-h-[680px] overflow-y-auto divide-y divide-slate-100">
              {filtered.map((q) => {
                const isSelected = q.id === activeId;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setActiveId(q.id)}
                    className={`w-full text-left px-4 py-3 transition-colors hover:bg-[#F7F9FC] ${
                      isSelected ? 'bg-[#EFF4FF]' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="font-mono font-semibold text-[#0B1F3A] tabular-nums">
                        No. {q.displayNumber} · {QUESTION_TYPE_META[q.type].shortLabel}
                      </span>
                      <span className="tabular-nums">
                        {q.cognitiveLevel} · {q.difficulty} · {q.weight}p
                      </span>
                    </div>
                    <p className="text-xs text-slate-800 line-clamp-2 mt-1 leading-snug">
                      {q.questionText || '(Rumusan soal belum diisi)'}
                    </p>
                    <div className="flex items-center gap-2 mt-1.5 text-[10px]">
                      {q.locked && <span className="text-amber-700 font-medium">Terkunci</span>}
                      {q.approved && <span className="text-emerald-700 font-medium">Disetujui</span>}
                      {q.validation && (
                        <span
                          className={
                            q.validation.status === 'Sesuai'
                              ? 'text-emerald-700'
                              : q.validation.status === 'Perlu diperiksa'
                              ? 'text-amber-700'
                              : 'text-red-700 font-medium'
                          }
                        >
                          {q.validation.status}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right full question editor */}
          {draft && activeQuestion && (
            <div className="lg:col-span-8 bg-white border border-[#DCE3EC] rounded-xl p-6 space-y-6">
              {/* Top toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#DCE3EC]">
                <div>
                  <p className="text-xs text-slate-500">
                    {QUESTION_TYPE_META[draft.type].roman}. {QUESTION_TYPE_META[draft.type].label}
                    {' · '}
                    <span className="font-mono">
                      {saving ? 'Menyimpan...' : dirty ? 'Belum tersimpan' : 'Tersimpan otomatis'}
                    </span>
                  </p>
                  <h2 className="font-display text-lg font-semibold text-[#0B1F3A]">
                    Soal Nomor {activeQuestion.displayNumber}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {!readOnly && (
                    <>
                      <button
                        type="button"
                        onClick={() => void onMoveQuestion(draft.id, 'up')}
                        title="Pindah ke atas"
                        className="p-2 text-slate-600 hover:bg-slate-100 rounded-md"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onMoveQuestion(draft.id, 'down')}
                        title="Pindah ke bawah"
                        className="p-2 text-slate-600 hover:bg-slate-100 rounded-md"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = { ...draft, locked: !draft.locked };
                          setDraft(next);
                          void persistDraft(next, true);
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border ${
                          draft.locked
                            ? 'border-amber-300 bg-amber-50 text-amber-800'
                            : 'border-[#DCE3EC] text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {draft.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                        {draft.locked ? 'Terkunci' : 'Kunci'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = { ...draft, approved: !draft.approved };
                          setDraft(next);
                          void persistDraft(next, true);
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border ${
                          draft.approved
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-[#DCE3EC] text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {draft.approved ? 'Disetujui' : 'Setujui'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void persistDraft(draft, false)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#0B1F3A] rounded-md hover:bg-[#132D52]"
                      >
                        <Save className="w-3.5 h-3.5" />
                        Simpan
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteQuestion(draft.id)}
                        title="Hapus soal"
                        className="p-2 text-slate-400 hover:text-red-600 rounded-md"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Stimulus */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Stimulus (opsional — teks bacaan, kasus, tabel, atau data singkat)
                </label>
                <textarea
                  rows={3}
                  disabled={readOnly}
                  value={draft.stimulus}
                  onChange={(e) => patchDraft({ stimulus: e.target.value })}
                  placeholder="Kosongkan apabila soal tidak memerlukan stimulus."
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE3EC] focus:outline-none focus:border-[#1E40AF] disabled:bg-slate-50"
                />
              </div>

              {/* Question text */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Rumusan Pertanyaan / Pernyataan Soal
                </label>
                <textarea
                  rows={3}
                  disabled={readOnly}
                  value={draft.questionText}
                  onChange={(e) => patchDraft({ questionText: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE3EC] focus:outline-none focus:border-[#1E40AF] disabled:bg-slate-50"
                />
              </div>

              {/* Type-specific Answer Editors */}
              {(draft.type === 'PG' || draft.type === 'PGK') && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-medium text-slate-700">
                      {draft.type === 'PG'
                        ? 'Pilihan Jawaban (pilih 1 kunci benar)'
                        : 'Pilihan Jawaban Kompleks (centang semua kunci benar)'}
                    </label>
                    {draft.type === 'PGK' && (
                      <select
                        value={draft.pgkVariant}
                        disabled={readOnly}
                        onChange={(e) => patchDraft({ pgkVariant: e.target.value as PgkVariant })}
                        className="px-2.5 py-1 text-xs border border-[#DCE3EC] rounded-md bg-white"
                      >
                        {Object.entries(PGK_VARIANT_LABELS).map(([k, l]) => (
                          <option key={k} value={k}>
                            {l}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {draft.options.map((opt, idx) => {
                    const isKey =
                      draft.type === 'PG'
                        ? draft.correctAnswer === opt.key
                        : draft.correctAnswers.includes(opt.key);
                    return (
                      <div key={opt.key} className="flex items-center gap-2.5">
                        {draft.type === 'PG' ? (
                          <input
                            type="radio"
                            name={`pg_key_${draft.id}`}
                            disabled={readOnly}
                            checked={isKey}
                            onChange={() => patchDraft({ correctAnswer: opt.key })}
                            aria-label={`Kunci ${opt.key}`}
                          />
                        ) : (
                          <input
                            type="checkbox"
                            disabled={readOnly}
                            checked={isKey}
                            onChange={() => {
                              const nextKeys = isKey
                                ? draft.correctAnswers.filter((k) => k !== opt.key)
                                : [...draft.correctAnswers, opt.key].sort();
                              patchDraft({ correctAnswers: nextKeys });
                            }}
                            aria-label={`Kunci ${opt.key}`}
                          />
                        )}
                        <span className="font-mono text-xs font-semibold text-[#0B1F3A] w-5">
                          {opt.key}.
                        </span>
                        <input
                          type="text"
                          disabled={readOnly}
                          value={opt.text}
                          onChange={(e) => {
                            const nextOpts = [...draft.options];
                            nextOpts[idx] = { ...opt, text: e.target.value };
                            patchDraft({ options: nextOpts });
                          }}
                          className={`flex-1 px-3 py-1.5 text-sm rounded-lg border ${
                            isKey
                              ? 'border-emerald-400 bg-emerald-50/40'
                              : 'border-[#DCE3EC]'
                          } focus:outline-none focus:border-[#1E40AF]`}
                        />
                        {!readOnly && draft.options.length > 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              const nextOpts = draft.options
                                .filter((_, i) => i !== idx)
                                .map((o, i) => ({ ...o, key: String.fromCharCode(65 + i) }));
                              patchDraft({ options: nextOpts });
                            }}
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}

                  {!readOnly && draft.options.length < 5 && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextKey = String.fromCharCode(65 + draft.options.length);
                        patchDraft({ options: [...draft.options, { key: nextKey, text: '' }] });
                      }}
                      className="text-xs font-medium text-[#1E40AF] hover:underline"
                    >
                      + Tambah pilihan ({String.fromCharCode(65 + draft.options.length)})
                    </button>
                  )}
                </div>
              )}

              {draft.type === 'BS' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-2">
                    Kunci Jawaban Pernyataan
                  </label>
                  <div className="flex items-center gap-3">
                    {(['Benar', 'Salah'] as const).map((val) => (
                      <button
                        key={val}
                        type="button"
                        disabled={readOnly}
                        onClick={() => patchDraft({ bsAnswer: val })}
                        className={`px-4 py-2 text-xs font-medium rounded-lg border ${
                          draft.bsAnswer === val
                            ? 'border-[#0B1F3A] bg-[#0B1F3A] text-white'
                            : 'border-[#DCE3EC] bg-white text-slate-700'
                        }`}
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {draft.type === 'MENJODOHKAN' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-700">
                      Pasangan Kolom A & Kolom B serta Kunci
                    </label>
                    {!readOnly && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const shuffled = shuffleMatchingRight(draft);
                            patchDraft({
                              matchingRight: shuffled.matchingRight,
                              matchingKeys: shuffled.matchingKeys,
                            });
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#1E40AF] hover:underline"
                        >
                          <Shuffle className="w-3.5 h-3.5" />
                          Acak urutan Kolom B
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const lid = String(draft.matchingLeft.length + 1);
                            const rid = String.fromCharCode(65 + draft.matchingRight.length);
                            patchDraft({
                              matchingLeft: [...draft.matchingLeft, { id: lid, text: '' }],
                              matchingRight: [...draft.matchingRight, { id: rid, text: '' }],
                              matchingKeys: [...draft.matchingKeys, { leftId: lid, rightId: rid }],
                            });
                          }}
                          className="text-xs text-slate-600 hover:text-slate-900"
                        >
                          + Pasangan
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <p className="text-[11px] font-semibold text-slate-500">Kolom A (Pernyataan)</p>
                      {draft.matchingLeft.map((item, idx) => (
                        <div key={item.id} className="flex items-center gap-2">
                          <span className="font-mono text-xs w-5 font-semibold">{item.id}.</span>
                          <input
                            type="text"
                            disabled={readOnly}
                            value={item.text}
                            onChange={(e) => {
                              const next = [...draft.matchingLeft];
                              next[idx] = { ...item, text: e.target.value };
                              patchDraft({ matchingLeft: next });
                            }}
                            className="flex-1 px-2.5 py-1.5 text-xs rounded-md border border-[#DCE3EC]"
                          />
                        </div>
                      ))}
                    </div>
                    <div className="space-y-2">
                      <p className="text-[11px] font-semibold text-slate-500">Kolom B (Jawaban Teracak)</p>
                      {draft.matchingRight.map((item, idx) => (
                        <div key={item.id} className="flex items-center gap-2">
                          <span className="font-mono text-xs w-5 font-semibold">{item.id}.</span>
                          <input
                            type="text"
                            disabled={readOnly}
                            value={item.text}
                            onChange={(e) => {
                              const next = [...draft.matchingRight];
                              next[idx] = { ...item, text: e.target.value };
                              patchDraft({ matchingRight: next });
                            }}
                            className="flex-1 px-2.5 py-1.5 text-xs rounded-md border border-[#DCE3EC]"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100">
                    <p className="text-[11px] font-semibold text-slate-500 mb-2">Kunci Pasangan</p>
                    <div className="flex flex-wrap gap-3">
                      {draft.matchingLeft.map((left) => {
                        const existing = draft.matchingKeys.find((k) => k.leftId === left.id);
                        return (
                          <div key={left.id} className="flex items-center gap-1.5 text-xs">
                            <span className="font-mono font-semibold">{left.id} →</span>
                            <select
                              disabled={readOnly}
                              value={existing?.rightId || ''}
                              onChange={(e) => {
                                const rest = draft.matchingKeys.filter((k) => k.leftId !== left.id);
                                patchDraft({
                                  matchingKeys: [...rest, { leftId: left.id, rightId: e.target.value }].sort(
                                    (a, b) => Number(a.leftId) - Number(b.leftId)
                                  ),
                                });
                              }}
                              className="px-2 py-1 font-mono text-xs border border-[#DCE3EC] rounded-md bg-white"
                            >
                              <option value="">-</option>
                              {draft.matchingRight.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.id}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {draft.type === 'ISIAN' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Kunci Jawaban Utama (singkat & spesifik)
                    </label>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={draft.shortAnswerKey}
                      onChange={(e) => patchDraft({ shortAnswerKey: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-emerald-300 bg-emerald-50/40"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Alternatif Jawaban Diterima (pisahkan dengan koma)
                    </label>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={draft.shortAnswerAlternatives.join(', ')}
                      onChange={(e) =>
                        patchDraft({
                          shortAnswerAlternatives: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      placeholder="Contoh: H2O, air murni"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE3EC]"
                    />
                  </div>
                </div>
              )}

              {draft.type === 'URAIAN' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Jawaban Ideal / Alternatif Jawaban Lengkap
                    </label>
                    <textarea
                      rows={4}
                      disabled={readOnly}
                      value={draft.essayIdealAnswer}
                      onChange={(e) => patchDraft({ essayIdealAnswer: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE3EC]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-xs font-medium text-slate-700">
                        Rubrik Penskoran Uraian (total kriteria:{' '}
                        <span className="font-mono font-semibold tabular-nums">
                          {draft.essayRubric.reduce((a, r) => a + (Number(r.skorMaksimal) || 0), 0)}
                        </span>{' '}
                        / bobot soal {draft.weight})
                      </label>
                      {!readOnly && (
                        <button
                          type="button"
                          onClick={() =>
                            patchDraft({
                              essayRubric: [
                                ...draft.essayRubric,
                                { kriteria: '', skorMaksimal: 2, deskriptor: '' },
                              ],
                            })
                          }
                          className="text-xs font-medium text-[#1E40AF] hover:underline"
                        >
                          + Tambah kriteria
                        </button>
                      )}
                    </div>
                    <div className="space-y-2">
                      {draft.essayRubric.map((r, idx) => (
                        <div key={idx} className="grid grid-cols-12 gap-2 items-start">
                          <input
                            type="text"
                            disabled={readOnly}
                            value={r.kriteria}
                            placeholder="Kriteria unsur"
                            onChange={(e) => {
                              const next = [...draft.essayRubric];
                              next[idx] = { ...r, kriteria: e.target.value };
                              patchDraft({ essayRubric: next });
                            }}
                            className="col-span-4 px-2.5 py-1.5 text-xs border border-[#DCE3EC] rounded-md"
                          />
                          <input
                            type="text"
                            disabled={readOnly}
                            value={r.deskriptor}
                            placeholder="Deskriptor penilaian"
                            onChange={(e) => {
                              const next = [...draft.essayRubric];
                              next[idx] = { ...r, deskriptor: e.target.value };
                              patchDraft({ essayRubric: next });
                            }}
                            className="col-span-6 px-2.5 py-1.5 text-xs border border-[#DCE3EC] rounded-md"
                          />
                          <div className="col-span-2 flex items-center gap-1">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              disabled={readOnly}
                              value={r.skorMaksimal}
                              onChange={(e) => {
                                const next = [...draft.essayRubric];
                                next[idx] = { ...r, skorMaksimal: Number(e.target.value) || 0 };
                                patchDraft({ essayRubric: next });
                              }}
                              className="w-full px-2 py-1.5 text-xs font-mono text-right border border-[#DCE3EC] rounded-md"
                            />
                            {!readOnly && (
                              <button
                                type="button"
                                onClick={() =>
                                  patchDraft({
                                    essayRubric: draft.essayRubric.filter((_, i) => i !== idx),
                                  })
                                }
                                className="text-slate-400 hover:text-red-600"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Metadata fields syncing directly to Kisi-Kisi & Kartu Soal */}
              <div className="pt-5 border-t border-[#DCE3EC] space-y-4">
                <p className="text-xs font-semibold text-[#0B1F3A]">
                  Metadata Kisi-Kisi & Kartu Soal (sinkron otomatis)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Level Kognitif</label>
                    <select
                      disabled={readOnly}
                      value={draft.cognitiveLevel}
                      onChange={(e) =>
                        patchDraft({ cognitiveLevel: e.target.value as CognitiveLevel })
                      }
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-[#DCE3EC] bg-white"
                    >
                      {COGNITIVE_LEVELS.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code} — {c.label} ({c.category})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Tingkat Kesulitan</label>
                    <select
                      disabled={readOnly}
                      value={draft.difficulty}
                      onChange={(e) =>
                        patchDraft({ difficulty: e.target.value as DifficultyLevel })
                      }
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-[#DCE3EC] bg-white"
                    >
                      {DIFFICULTY_LEVELS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Bobot Skor</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      disabled={readOnly}
                      value={draft.weight}
                      onChange={(e) => patchDraft({ weight: Math.max(0, Number(e.target.value) || 0) })}
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-md border border-[#DCE3EC]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Materi Pokok</label>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={draft.materi}
                      onChange={(e) => patchDraft({ materi: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs rounded-md border border-[#DCE3EC]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Sumber Materi Rujukan</label>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={draft.sourceReference}
                      onChange={(e) => patchDraft({ sourceReference: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs rounded-md border border-[#DCE3EC]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-600 mb-1">Tujuan Pembelajaran</label>
                  <input
                    type="text"
                    disabled={readOnly}
                    value={draft.tujuanPembelajaran}
                    onChange={(e) => patchDraft({ tujuanPembelajaran: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs rounded-md border border-[#DCE3EC]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Indikator Soal</label>
                  <input
                    type="text"
                    disabled={readOnly}
                    value={draft.indikatorSoal}
                    onChange={(e) => patchDraft({ indikatorSoal: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs rounded-md border border-[#DCE3EC]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Pembahasan Singkat</label>
                  <textarea
                    rows={2}
                    disabled={readOnly}
                    value={draft.explanation}
                    onChange={(e) => patchDraft({ explanation: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs rounded-md border border-[#DCE3EC]"
                  />
                </div>
              </div>

              {/* AI Perbaiki / Buat Alternatif toolbar */}
              {!readOnly && (
                <div className="pt-5 border-t border-[#DCE3EC] space-y-3">
                  <p className="text-xs font-semibold text-[#0B1F3A]">
                    Bantuan AI untuk Butir Ini
                    {draft.approved && (
                      <span className="ml-2 font-normal text-amber-700">
                        (Soal sudah disetujui — usulan AI tidak akan menimpa tanpa persetujuan Anda)
                      </span>
                    )}
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={aiInstruction}
                      onChange={(e) => setAiInstruction(e.target.value)}
                      placeholder="Instruksi opsional (mis: tingkatkan ke C4, sederhanakan bahasa, perjelas pengecoh)..."
                      className="flex-1 px-3 py-2 text-xs rounded-lg border border-[#DCE3EC]"
                    />
                    <button
                      type="button"
                      disabled={aiBusy}
                      onClick={() => void handleAskAi('improve')}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1E40AF] rounded-lg hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap"
                    >
                      {aiBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                      Perbaiki Soal
                    </button>
                    <button
                      type="button"
                      disabled={aiBusy}
                      onClick={() => void handleAskAi('alternative')}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0B1F3A] bg-white border border-[#DCE3EC] rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Buat Alternatif
                    </button>
                  </div>

                  {aiSuggestion && (
                    <div className="p-4 rounded-lg bg-[#EFF4FF] border border-[#93C5FD] space-y-3 text-xs">
                      <div className="flex items-center justify-between">
                        <p className="font-semibold text-[#0B1F3A]">
                          Pratinjau Usulan AI (belum diterapkan)
                        </p>
                        <button
                          type="button"
                          onClick={() => setAiSuggestion(null)}
                          className="text-slate-500 hover:text-slate-800"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      {aiSuggestion.catatanPerubahan && (
                        <p className="text-[#1E40AF] italic">{aiSuggestion.catatanPerubahan}</p>
                      )}
                      {aiSuggestion.stimulus && (
                        <p className="bg-white/80 p-2 rounded border border-slate-200 text-slate-700">
                          <strong>Stimulus:</strong> {aiSuggestion.stimulus}
                        </p>
                      )}
                      <p className="text-slate-900 font-medium">{aiSuggestion.questionText}</p>
                      {Array.isArray(aiSuggestion.options) && aiSuggestion.options.length > 0 && (
                        <ul className="space-y-0.5 pl-4">
                          {aiSuggestion.options.map((o) => (
                            <li key={o.key}>
                              <strong>{o.key}.</strong> {o.text}
                            </li>
                          ))}
                        </ul>
                      )}
                      <p className="text-slate-600">
                        Kunci:{' '}
                        <strong>
                          {aiSuggestion.correctAnswer ||
                            (aiSuggestion.correctAnswers?.length
                              ? aiSuggestion.correctAnswers.join(', ')
                              : aiSuggestion.bsAnswer ||
                                aiSuggestion.shortAnswerKey ||
                                aiSuggestion.essayIdealAnswer?.slice(0, 120) ||
                                '-')}
                        </strong>{' '}
                        · {aiSuggestion.cognitiveLevel || draft.cognitiveLevel} ·{' '}
                        {aiSuggestion.difficulty || draft.difficulty}
                      </p>
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setAiSuggestion(null)}
                          className="px-3 py-1.5 text-slate-600 hover:text-slate-900"
                        >
                          Tolak
                        </button>
                        <button
                          type="button"
                          onClick={() => void applyAiSuggestion()}
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 font-medium text-white bg-[#0B1F3A] rounded-md hover:bg-[#132D52]"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Terapkan ke Soal Ini
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
