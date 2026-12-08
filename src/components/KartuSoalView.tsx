import { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { QUESTION_TYPE_META, QUESTION_TYPE_ORDER } from '../constants';
import { exportToDocx, exportToPdf } from '../lib/exporters';
import {
  formatAnswerKeyText,
  formatScoringGuideText,
  sortAndNumberQuestions,
} from '../lib/helpers';
import { Assessment, Question, QuestionType, SchoolSettings } from '../types';
import { KopSurat } from './KopSurat';

interface KartuSoalViewProps {
  assessment: Assessment;
  questions: Question[];
  settings: SchoolSettings;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function KartuSoalView({
  assessment,
  questions,
  settings,
  onNotify,
}: KartuSoalViewProps) {
  const [filterType, setFilterType] = useState<'ALL' | QuestionType>('ALL');
  const [busy, setBusy] = useState<string | null>(null);

  const numbered = useMemo(() => sortAndNumberQuestions(questions), [questions]);
  const visible = useMemo(
    () => (filterType === 'ALL' ? numbered : numbered.filter((q) => q.type === filterType)),
    [numbered, filterType]
  );
  const id = assessment.identity;

  const doExport = async (fmt: 'docx' | 'pdf') => {
    setBusy(fmt);
    try {
      if (fmt === 'docx') await exportToDocx(assessment, questions, settings, 'kartu');
      else await exportToPdf(assessment, questions, settings, 'kartu');
      onNotify(`Kartu soal berhasil diekspor ke .${fmt.toUpperCase()}.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengekspor kartu soal.', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">Langkah 10 · 1 Kartu per Butir Soal</p>
          <h1 className="font-display text-2xl font-semibold text-[#0B1F3A] mt-0.5">
            Kartu Soal ({visible.length} Kartu)
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Setiap kartu memuat 15 komponen standar administrasi asesmen sekolah dan siap dicetak
            atau diekspor.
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
            disabled={numbered.length === 0}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132D52] disabled:opacity-40 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak Kartu
          </button>
        </div>
      </div>

      {/* Filter tabs */}
      <div className="no-print flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto w-fit max-w-full">
        <button
          type="button"
          onClick={() => setFilterType('ALL')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
            filterType === 'ALL' ? 'bg-white text-[#0B1F3A] shadow-sm' : 'text-slate-600'
          }`}
        >
          Semua ({numbered.length})
        </button>
        {QUESTION_TYPE_ORDER.map((t) => {
          const c = numbered.filter((q) => q.type === t).length;
          return (
            <button
              key={t}
              type="button"
              onClick={() => setFilterType(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                filterType === t ? 'bg-white text-[#0B1F3A] shadow-sm' : 'text-slate-600'
              }`}
            >
              {QUESTION_TYPE_META[t].shortLabel} ({c})
            </button>
          );
        })}
      </div>

      {visible.length === 0 ? (
        <div className="bg-white border border-[#DCE3EC] rounded-xl py-16 text-center text-sm text-slate-500">
          Belum ada kartu soal untuk ditampilkan.
        </div>
      ) : (
        <div className="space-y-6">
          {visible.map((q) => (
            <div
              key={q.id}
              className="print-sheet print-avoid-break bg-white border border-[#DCE3EC] rounded-xl p-6 sm:p-8 exam-paper overflow-x-auto"
            >
              <KopSurat
                settings={settings}
                documentTitle={id.fullDocumentTitle}
                subtitle={`KARTU SOAL NOMOR ${q.displayNumber}`}
                includeLogo={assessment.exportPrefs.includeLogo}
                compact
              />

              <table className="w-full text-[9pt] border border-slate-800 mt-2">
                <tbody>
                  <tr>
                    <td className="border border-slate-700 bg-slate-50 font-bold px-2.5 py-1.5 w-[20%]">
                      Satuan Pendidikan
                    </td>
                    <td className="border border-slate-700 px-2.5 py-1.5 w-[30%]">
                      {settings.schoolName}
                    </td>
                    <td className="border border-slate-700 bg-slate-50 font-bold px-2.5 py-1.5 w-[20%]">
                      Tahun Ajaran
                    </td>
                    <td className="border border-slate-700 px-2.5 py-1.5 w-[30%]">
                      {id.academicYear}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-700 bg-slate-50 font-bold px-2.5 py-1.5">
                      Mata Pelajaran
                    </td>
                    <td className="border border-slate-700 px-2.5 py-1.5">{id.subject}</td>
                    <td className="border border-slate-700 bg-slate-50 font-bold px-2.5 py-1.5">
                      Kelas / Semester
                    </td>
                    <td className="border border-slate-700 px-2.5 py-1.5">
                      {id.grade} / {id.semester}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-700 bg-slate-50 font-bold px-2.5 py-1.5">
                      Nomor Soal
                    </td>
                    <td className="border border-slate-700 px-2.5 py-1.5 font-bold tabular-nums">
                      {q.displayNumber}
                    </td>
                    <td className="border border-slate-700 bg-slate-50 font-bold px-2.5 py-1.5">
                      Bentuk Soal
                    </td>
                    <td className="border border-slate-700 px-2.5 py-1.5">
                      {QUESTION_TYPE_META[q.type].label}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-700 bg-slate-50 font-bold px-2.5 py-1.5">
                      Level Kognitif
                    </td>
                    <td className="border border-slate-700 px-2.5 py-1.5 font-bold">
                      {q.cognitiveLevel}
                    </td>
                    <td className="border border-slate-700 bg-slate-50 font-bold px-2.5 py-1.5">
                      Tingkat Kesulitan
                    </td>
                    <td className="border border-slate-700 px-2.5 py-1.5">{q.difficulty}</td>
                  </tr>
                  <tr>
                    <td className="border border-slate-700 bg-slate-50 font-bold px-2.5 py-1.5">
                      Tujuan Pembelajaran
                    </td>
                    <td className="border border-slate-700 px-2.5 py-1.5" colSpan={3}>
                      {q.tujuanPembelajaran || '-'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-700 bg-slate-50 font-bold px-2.5 py-1.5">
                      Materi
                    </td>
                    <td className="border border-slate-700 px-2.5 py-1.5">{q.materi || '-'}</td>
                    <td className="border border-slate-700 bg-slate-50 font-bold px-2.5 py-1.5">
                      Sumber Materi
                    </td>
                    <td className="border border-slate-700 px-2.5 py-1.5">
                      {q.sourceReference || '-'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-700 bg-slate-50 font-bold px-2.5 py-1.5">
                      Indikator Soal
                    </td>
                    <td className="border border-slate-700 px-2.5 py-1.5" colSpan={3}>
                      {q.indikatorSoal || '-'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-700 px-3 py-3" colSpan={4}>
                      <p className="font-bold text-[8.5pt] uppercase text-slate-600 mb-1.5">
                        Rumusan Butir Soal:
                      </p>
                      {q.stimulus && (
                        <div className="bg-slate-50 border border-slate-300 p-2 mb-2 text-[9pt] whitespace-pre-line">
                          {q.stimulus}
                        </div>
                      )}
                      <p className="text-[9.5pt] whitespace-pre-line">
                        <strong>{q.displayNumber}.</strong> {q.questionText}
                      </p>
                      {(q.type === 'PG' || q.type === 'PGK') && (
                        <ul className="mt-1.5 pl-5 space-y-0.5 text-[9.2pt]">
                          {q.options.map((o) => (
                            <li key={o.key}>
                              {q.type === 'PGK' ? '☐ ' : ''}
                              <strong>{o.key}.</strong> {o.text}
                            </li>
                          ))}
                        </ul>
                      )}
                      {q.type === 'BS' && (
                        <p className="mt-1.5 pl-5 text-[9pt]">[ &nbsp; ] Benar &nbsp;&nbsp;&nbsp; [ &nbsp; ] Salah</p>
                      )}
                      {q.type === 'MENJODOHKAN' && (
                        <div className="mt-2 grid grid-cols-2 gap-4 text-[8.8pt] pl-4">
                          <div>
                            <p className="font-bold">Kolom A:</p>
                            {q.matchingLeft.map((m) => (
                              <p key={m.id}>
                                {m.id}. {m.text}
                              </p>
                            ))}
                          </div>
                          <div>
                            <p className="font-bold">Kolom B:</p>
                            {q.matchingRight.map((m) => (
                              <p key={m.id}>
                                {m.id}. {m.text}
                              </p>
                            ))}
                          </div>
                        </div>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-700 bg-slate-50 font-bold px-2.5 py-1.5 align-top">
                      Kunci Jawaban
                    </td>
                    <td className="border border-slate-700 px-2.5 py-1.5 font-bold align-top whitespace-pre-line">
                      {formatAnswerKeyText(q)}
                    </td>
                    <td className="border border-slate-700 bg-slate-50 font-bold px-2.5 py-1.5 align-top">
                      Pedoman Penskoran
                    </td>
                    <td className="border border-slate-700 px-2.5 py-1.5 align-top">
                      {formatScoringGuideText(q)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
