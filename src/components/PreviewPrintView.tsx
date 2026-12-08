import { useMemo } from 'react';
import { Columns2, Download, Printer } from 'lucide-react';
import { QUESTION_TYPE_META } from '../constants';
import { exportToDocx, exportToPdf } from '../lib/exporters';
import {
  formatIndonesianDate,
  groupNumberedByType,
  sortAndNumberQuestions,
} from '../lib/helpers';
import { Assessment, ExportPreferences, Question, SchoolSettings } from '../types';
import { KopSurat } from './KopSurat';

interface PreviewPrintViewProps {
  assessment: Assessment;
  questions: Question[];
  settings: SchoolSettings;
  readOnly: boolean;
  onChangeExportPrefs: (next: ExportPreferences) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function PreviewPrintView({
  assessment,
  questions,
  settings,
  readOnly,
  onChangeExportPrefs,
  onNotify,
}: PreviewPrintViewProps) {
  const numbered = useMemo(() => sortAndNumberQuestions(questions), [questions]);
  const groups = useMemo(() => groupNumberedByType(numbered), [numbered]);
  const id = assessment.identity;
  const prefs = assessment.exportPrefs;

  const fontStack =
    prefs.fontFamily === 'Arial'
      ? 'Arial, Helvetica, sans-serif'
      : prefs.fontFamily === 'Calibri'
      ? 'Calibri, "Public Sans", sans-serif'
      : prefs.fontFamily === 'Georgia'
      ? 'Georgia, "Times New Roman", serif'
      : '"Times New Roman", Times, Georgia, serif';

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="no-print flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">Langkah 11 · Pratinjau A4 Siap Cetak</p>
          <h1 className="font-display text-2xl font-semibold text-[#0B1F3A] mt-0.5">
            Preview Naskah Soal
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Penomoran berurutan otomatis 1–{numbered.length} tanpa nomor terlewat atau ganda.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!readOnly && (
            <button
              type="button"
              onClick={() =>
                onChangeExportPrefs({ ...prefs, pgColumns: prefs.pgColumns === 2 ? 1 : 2 })
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0B1F3A] bg-white border border-[#DCE3EC] rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <Columns2 className="w-3.5 h-3.5" />
              PG: {prefs.pgColumns === 2 ? '2 Kolom (Hemat Kertas)' : '1 Kolom'}
            </button>
          )}
          <button
            type="button"
            disabled={numbered.length === 0}
            onClick={async () => {
              try {
                await exportToDocx(assessment, questions, settings, 'naskah');
                onNotify('Naskah soal Word (.docx) berhasil diunduh.', 'success');
              } catch (e) {
                onNotify(e instanceof Error ? e.message : 'Gagal ekspor Word.', 'error');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0B1F3A] bg-white border border-[#DCE3EC] rounded-lg hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Word (.docx)
          </button>
          <button
            type="button"
            disabled={numbered.length === 0}
            onClick={async () => {
              try {
                await exportToPdf(assessment, questions, settings, 'naskah');
                onNotify('Naskah soal PDF berhasil diunduh.', 'success');
              } catch (e) {
                onNotify(e instanceof Error ? e.message : 'Gagal ekspor PDF.', 'error');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0B1F3A] bg-white border border-[#DCE3EC] rounded-lg hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            PDF (.pdf)
          </button>
          <button
            type="button"
            disabled={numbered.length === 0}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132D52] disabled:opacity-40 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak Naskah A4
          </button>
        </div>
      </div>

      {/* Authentic A4 Paper Preview */}
      <div className="bg-slate-200/70 p-3 sm:p-8 rounded-xl print-sheet overflow-x-auto">
        <div
          className="exam-paper bg-white mx-auto shadow-sm border border-slate-300 print-sheet"
          style={{
            width: '210mm',
            minHeight: '297mm',
            paddingTop: `${prefs.marginTopMm || 15}mm`,
            paddingBottom: `${prefs.marginBottomMm || 15}mm`,
            paddingLeft: `${prefs.marginLeftMm || 18}mm`,
            paddingRight: `${prefs.marginRightMm || 15}mm`,
            fontFamily: fontStack,
            fontSize: `${prefs.fontSizePt || 11}pt`,
          }}
        >
          {/* HALAMAN IDENTITAS */}
          <KopSurat
            settings={settings}
            documentTitle={id.fullDocumentTitle}
            includeLogo={prefs.includeLogo}
          />

          <div className="border border-slate-800 px-4 py-2.5 my-3 text-[10pt]">
            <table className="w-full">
              <tbody>
                <tr>
                  <td className="font-bold py-0.5 w-[20%]">Mata Pelajaran</td>
                  <td className="py-0.5 w-[33%]">: {id.subject || '.........................'}</td>
                  <td className="font-bold py-0.5 w-[17%]">Hari / Tanggal</td>
                  <td className="py-0.5 w-[30%]">: {formatIndonesianDate(id.examDate)}</td>
                </tr>
                <tr>
                  <td className="font-bold py-0.5">Kelas / Semester</td>
                  <td className="py-0.5">
                    : {id.grade} / {id.semester}
                  </td>
                  <td className="font-bold py-0.5">Waktu</td>
                  <td className="py-0.5">: {id.timeAllocation || '.........................'}</td>
                </tr>
                <tr>
                  <td className="font-bold py-0.5">Tahun Ajaran</td>
                  <td className="py-0.5">: {id.academicYear || '.........................'}</td>
                  <td className="font-bold py-0.5">Kurikulum</td>
                  <td className="py-0.5">: {id.curriculum}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="border-b-2 border-slate-800 pb-2.5 mb-5 text-[9.5pt]">
            <p className="font-bold uppercase tracking-wide mb-1">PETUNJUK UMUM:</p>
            <ol className="list-decimal pl-5 space-y-0.5">
              {id.generalInstructions.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ol>
          </div>

          {/* BAGIAN SOAL I - VI */}
          {numbered.length === 0 ? (
            <div className="text-center font-sans text-slate-400 py-20 text-sm">
              Belum ada butir soal. Buat soal melalui menu Generator Soal AI atau Editor Soal.
            </div>
          ) : (
            <div className="space-y-6">
              {groups.map((g) => {
                const meta = QUESTION_TYPE_META[g.type];
                const sectionInstr =
                  id.sectionInstructions?.[g.type] || meta.defaultInstruction;
                const useTwoCols = g.type === 'PG' && prefs.pgColumns === 2;
                return (
                  <section key={g.type}>
                    <div className="mb-2.5 print-avoid-break">
                      <h2 className="font-bold text-[11pt] text-[#0B1F3A]">
                        {meta.roman}. {meta.heading}
                      </h2>
                      <p className="italic text-[9.5pt] text-slate-700">{sectionInstr}</p>
                    </div>

                    <div className={useTwoCols ? 'columns-2 gap-6 space-y-3' : 'space-y-3.5'}>
                      {g.items.map((q) => (
                        <div key={q.id} className="print-avoid-break break-inside-avoid">
                          {q.stimulus.trim() && (
                            <div className="ml-6 mb-1.5 px-2.5 py-1.5 bg-slate-50 border border-slate-300 text-[9.5pt] whitespace-pre-line">
                              {q.stimulus.trim()}
                            </div>
                          )}
                          <div className="flex items-start gap-2">
                            <span className="font-bold w-6 shrink-0 tabular-nums">
                              {q.displayNumber}.
                            </span>
                            <div className="flex-1 min-w-0">
                              <p className="whitespace-pre-line">{q.questionText}</p>

                              {(q.type === 'PG' || q.type === 'PGK') && (
                                <ul className="mt-1 space-y-0.5 pl-1">
                                  {q.options.map((opt) => (
                                    <li key={opt.key} className="flex items-start gap-1.5">
                                      <span className="font-bold shrink-0">
                                        {q.type === 'PGK' ? '☐ ' : ''}
                                        {opt.key}.
                                      </span>
                                      <span>{opt.text}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}

                              {q.type === 'BS' && (
                                <p className="mt-1 text-[9.5pt]">
                                  [ &nbsp;&nbsp; ] Benar &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; [ &nbsp;&nbsp; ] Salah
                                </p>
                              )}

                              {q.type === 'MENJODOHKAN' && (
                                <table className="w-full mt-2 text-[9.2pt] border border-slate-700">
                                  <thead>
                                    <tr className="bg-slate-100">
                                      <th className="border border-slate-700 px-1.5 py-1 w-8 text-center">
                                        No
                                      </th>
                                      <th className="border border-slate-700 px-2 py-1 text-left w-[42%]">
                                        Kolom A (Pernyataan)
                                      </th>
                                      <th className="border border-slate-700 px-1.5 py-1 w-10 text-center">
                                        Kode
                                      </th>
                                      <th className="border border-slate-700 px-2 py-1 text-left w-[42%]">
                                        Kolom B (Pasangan)
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {Array.from({
                                      length: Math.max(
                                        q.matchingLeft.length,
                                        q.matchingRight.length
                                      ),
                                    }).map((_, rIdx) => (
                                      <tr key={rIdx}>
                                        <td className="border border-slate-700 px-1.5 py-1 text-center">
                                          {q.matchingLeft[rIdx]?.id || ''}
                                        </td>
                                        <td className="border border-slate-700 px-2 py-1">
                                          {q.matchingLeft[rIdx]?.text || ''}
                                        </td>
                                        <td className="border border-slate-700 px-1.5 py-1 text-center font-bold">
                                          {q.matchingRight[rIdx]?.id || ''}
                                        </td>
                                        <td className="border border-slate-700 px-2 py-1">
                                          {q.matchingRight[rIdx]?.text || ''}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              )}

                              {q.type === 'ISIAN' && (
                                <p className="mt-1 text-[9.5pt]">
                                  Jawaban: ........................................................................
                                </p>
                              )}

                              {q.type === 'URAIAN' && (
                                <p className="mt-1 text-[8.8pt] italic text-slate-600">
                                  (Skor maksimal: {q.weight})
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}

              <p className="text-center text-[9.5pt] font-bold pt-6 border-t border-slate-300">
                — Selamat Mengerjakan —
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
