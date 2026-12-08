import { useMemo, useState } from 'react';
import { Calculator, Download, Printer } from 'lucide-react';
import { QUESTION_TYPE_META, QUESTION_TYPE_ORDER } from '../constants';
import { exportToDocx, exportToPdf, exportToXlsx } from '../lib/exporters';
import {
  formatAnswerKeyText,
  formatIndonesianDate,
  formatScoringGuideText,
  groupNumberedByType,
  round1,
  sortAndNumberQuestions,
} from '../lib/helpers';
import { Assessment, Question, QuestionType, SchoolSettings } from '../types';
import { KopSurat } from './KopSurat';

interface AnswerKeyViewProps {
  assessment: Assessment;
  questions: Question[];
  settings: SchoolSettings;
  readOnly: boolean;
  onBulkUpdateTypeWeight: (type: QuestionType, weightPerQuestion: number) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function AnswerKeyView({
  assessment,
  questions,
  settings,
  readOnly,
  onBulkUpdateTypeWeight,
  onNotify,
}: AnswerKeyViewProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [simScore, setSimScore] = useState<number>(80);

  const numbered = useMemo(() => sortAndNumberQuestions(questions), [questions]);
  const groups = useMemo(() => groupNumberedByType(numbered), [numbered]);
  const totalMaxScore = useMemo(
    () => round1(numbered.reduce((sum, q) => sum + (Number(q.weight) || 0), 0)),
    [numbered]
  );
  const essays = useMemo(() => numbered.filter((q) => q.type === 'URAIAN'), [numbered]);

  const convertedGrade =
    totalMaxScore > 0 ? Math.min(100, round1((Math.min(simScore, totalMaxScore) / totalMaxScore) * 100)) : 0;

  const doExport = async (fmt: 'docx' | 'pdf' | 'xlsx') => {
    setBusy(fmt);
    try {
      if (fmt === 'docx') await exportToDocx(assessment, questions, settings, 'kunci');
      else if (fmt === 'pdf') await exportToPdf(assessment, questions, settings, 'kunci');
      else await exportToXlsx(assessment, questions, settings, 'kunci');
      onNotify(`Kunci jawaban & pedoman penskoran diekspor ke .${fmt.toUpperCase()}.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengekspor kunci jawaban.', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">Langkah 10 · Kunci, Skor & Rubrik Uraian</p>
          <h1 className="font-display text-2xl font-semibold text-[#0B1F3A] mt-0.5">
            Kunci Jawaban & Pedoman Penskoran
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Dokumen terpisah lengkap untuk 6 bentuk soal, pengaturan bobot per bentuk, rubrik
            uraian, dan konversi nilai ke skala 0–100.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={!!busy || numbered.length === 0}
            onClick={() => void doExport('docx')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0B1F3A] bg-white border border-[#DCE3EC] rounded-lg hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Word (.docx)
          </button>
          <button
            type="button"
            disabled={!!busy || numbered.length === 0}
            onClick={() => void doExport('pdf')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0B1F3A] bg-white border border-[#DCE3EC] rounded-lg hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            PDF (.pdf)
          </button>
          <button
            type="button"
            disabled={!!busy || numbered.length === 0}
            onClick={() => void doExport('xlsx')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0B1F3A] bg-white border border-[#DCE3EC] rounded-lg hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Excel (.xlsx)
          </button>
          <button
            type="button"
            disabled={numbered.length === 0}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132D52] disabled:opacity-40 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak
          </button>
        </div>
      </div>

      {/* Quick Score Weight Configurator + Scale 0-100 Simulator */}
      {numbered.length > 0 && (
        <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-[#DCE3EC] rounded-xl p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE3EC]">
              <h2 className="font-display text-sm font-semibold text-[#0B1F3A]">
                Pengaturan Cepat Skor per Bentuk Soal
              </h2>
              <span className="font-mono text-xs font-semibold tabular-nums text-[#1E40AF]">
                Total Skor Maksimal: {totalMaxScore}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {QUESTION_TYPE_ORDER.map((type) => {
                const items = numbered.filter((q) => q.type === type);
                const sampleWeight = items[0]?.weight ?? assessment.composition.rows[type]?.weightPerQuestion ?? 0;
                return (
                  <div key={type} className="space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600 truncate">
                      {QUESTION_TYPE_META[type].shortLabel} ({items.length})
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      disabled={readOnly || items.length === 0}
                      defaultValue={sampleWeight}
                      key={`${type}_${sampleWeight}_${items.length}`}
                      onBlur={(e) => {
                        const v = Math.max(0, Number(e.target.value) || 0);
                        if (items.length > 0 && v !== sampleWeight) {
                          void onBulkUpdateTypeWeight(type, v);
                        }
                      }}
                      className="w-full px-2.5 py-1.5 text-xs font-mono text-right tabular-nums border border-[#DCE3EC] rounded-md disabled:bg-slate-50"
                    />
                  </div>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500 mt-2">
              Ubah angka lalu klik di luar kotak untuk memperbarui skor seluruh butir pada bentuk soal tersebut.
            </p>
          </div>

          <div className="lg:col-span-4 bg-white border border-[#DCE3EC] rounded-xl p-5 flex flex-col justify-between">
            <div className="flex items-center gap-2 pb-2 border-b border-[#DCE3EC]">
              <Calculator className="w-4 h-4 text-[#1E40AF]" />
              <h2 className="font-display text-sm font-semibold text-[#0B1F3A]">
                Simulasi Konversi Nilai (0–100)
              </h2>
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Skor Perolehan</label>
                <input
                  type="number"
                  min={0}
                  max={totalMaxScore || 100}
                  value={simScore}
                  onChange={(e) => setSimScore(Math.max(0, Number(e.target.value) || 0))}
                  className="w-24 px-2.5 py-1.5 text-sm font-mono tabular-nums border border-[#DCE3EC] rounded-md"
                />
              </div>
              <div className="text-right">
                <p className="text-[11px] text-slate-500">Nilai Akhir</p>
                <p className="font-mono text-2xl font-bold text-[#0B1F3A] tabular-nums">
                  {convertedGrade}
                </p>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 font-mono mt-2">
              Rumus: (Skor / {totalMaxScore || 100}) × 100
            </p>
          </div>
        </div>
      )}

      {/* Printable Official Answer Key Document */}
      <div className="print-sheet bg-white border border-[#DCE3EC] rounded-xl p-6 sm:p-10 exam-paper overflow-x-auto">
        <KopSurat
          settings={settings}
          documentTitle={assessment.identity.fullDocumentTitle}
          subtitle="KUNCI JAWABAN DAN PEDOMAN PENSKORAN"
          includeLogo={assessment.exportPrefs.includeLogo}
        />

        <div className="text-[9.5pt] flex flex-wrap justify-between gap-2 pb-3 mb-4 border-b border-slate-400">
          <span>
            <strong>Mata Pelajaran:</strong> {assessment.identity.subject}
          </span>
          <span>
            <strong>Kelas/Sem:</strong> {assessment.identity.grade} / {assessment.identity.semester}
          </span>
          <span>
            <strong>Tahun Ajaran:</strong> {assessment.identity.academicYear}
          </span>
          <span>
            <strong>Total Skor Maks.:</strong> {totalMaxScore}
          </span>
        </div>

        {numbered.length === 0 ? (
          <p className="text-center text-sm font-sans text-slate-500 py-14">
            Belum ada soal yang dihasilkan.
          </p>
        ) : (
          <div className="space-y-6">
            {groups.map((g) => {
              const meta = QUESTION_TYPE_META[g.type];
              const subtotal = round1(g.items.reduce((a, q) => a + (Number(q.weight) || 0), 0));
              return (
                <div key={g.type} className="print-avoid-break">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-[10.5pt] font-bold text-[#0B1F3A]">
                      {meta.roman}. {meta.heading} ({g.items.length} soal)
                    </h3>
                    <span className="text-[9pt] font-bold">Subtotal Skor: {subtotal}</span>
                  </div>
                  <table className="w-full text-[9pt] border border-slate-800">
                    <thead>
                      <tr className="bg-slate-100 text-left">
                        <th className="border border-slate-700 px-2 py-1.5 text-center w-14">
                          No. Soal
                        </th>
                        <th className="border border-slate-700 px-2 py-1.5 w-[38%]">
                          {g.type === 'URAIAN' ? 'Jawaban Ideal' : 'Kunci Jawaban'}
                        </th>
                        <th className="border border-slate-700 px-2 py-1.5 text-center w-16">
                          Skor
                        </th>
                        <th className="border border-slate-700 px-2 py-1.5">
                          Pedoman Penskoran & Pembahasan
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {g.items.map((q) => (
                        <tr key={q.id} className="align-top">
                          <td className="border border-slate-700 px-2 py-1.5 text-center font-bold tabular-nums">
                            {q.displayNumber}
                          </td>
                          <td className="border border-slate-700 px-2 py-1.5 font-semibold whitespace-pre-line">
                            {formatAnswerKeyText(q)}
                          </td>
                          <td className="border border-slate-700 px-2 py-1.5 text-center font-bold tabular-nums">
                            {q.weight}
                          </td>
                          <td className="border border-slate-700 px-2 py-1.5 text-[8.5pt]">
                            <p>{formatScoringGuideText(q)}</p>
                            {q.explanation && (
                              <p className="italic text-slate-600 mt-1">
                                Pembahasan: {q.explanation}
                              </p>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })}

            {/* Detailed Essay Rubrics */}
            {essays.length > 0 && (
              <div className="pt-4 border-t border-slate-400 space-y-4">
                <h3 className="text-[11pt] font-bold text-[#0B1F3A]">
                  RUBRIK PENILAIAN RINCI SOAL URAIAN
                </h3>
                {essays.map((eq) => (
                  <div key={eq.id} className="print-avoid-break">
                    <p className="text-[9.5pt] font-bold mb-1">
                      Soal Nomor {eq.displayNumber} (Skor Maksimal: {eq.weight})
                    </p>
                    <table className="w-full text-[8.8pt] border border-slate-800">
                      <thead>
                        <tr className="bg-slate-100">
                          <th className="border border-slate-700 px-2 py-1.5 text-left w-[28%]">
                            Kriteria / Unsur Jawaban
                          </th>
                          <th className="border border-slate-700 px-2 py-1.5 text-left">
                            Deskriptor & Rentang Penilaian
                          </th>
                          <th className="border border-slate-700 px-2 py-1.5 text-center w-20">
                            Skor Maks.
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(eq.essayRubric.length > 0
                          ? eq.essayRubric
                          : [
                              {
                                kriteria: 'Ketepatan & kelengkapan jawaban',
                                skorMaksimal: eq.weight,
                                deskriptor: eq.essayIdealAnswer || '-',
                              },
                            ]
                        ).map((r, i) => (
                          <tr key={i}>
                            <td className="border border-slate-700 px-2 py-1.5 font-semibold">
                              {r.kriteria}
                            </td>
                            <td className="border border-slate-700 px-2 py-1.5">
                              {r.deskriptor}
                            </td>
                            <td className="border border-slate-700 px-2 py-1.5 text-center font-bold tabular-nums">
                              0 – {r.skorMaksimal}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            )}

            {/* Formula box */}
            <div className="border border-slate-800 p-3 text-[9.5pt] bg-slate-50 print-avoid-break">
              <p className="font-bold">RUMUS PERHITUNGAN NILAI AKHIR (SKALA 0–100):</p>
              <p className="mt-1">
                Nilai Akhir = (Jumlah Skor Perolehan ÷ {totalMaxScore || 100}) × 100
              </p>
            </div>

            <div className="grid grid-cols-2 gap-8 mt-8 text-[9.5pt] print-avoid-break">
              <div>
                <p>Mengetahui,</p>
                <p>Kepala {settings.schoolName}</p>
                <div className="h-14" />
                <p className="font-bold underline">{settings.principalName}</p>
                <p>NIP. {settings.principalNip || '-'}</p>
              </div>
              <div className="pl-8">
                <p>Darmaraja, {formatIndonesianDate(assessment.identity.examDate)}</p>
                <p>Guru Mata Pelajaran,</p>
                <div className="h-14" />
                <p className="font-bold underline">{assessment.identity.authorName || '-'}</p>
                <p>NIP. {assessment.identity.authorNip || '-'}</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
