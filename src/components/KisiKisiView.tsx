import { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { QUESTION_TYPE_META } from '../constants';
import { exportToDocx, exportToPdf, exportToXlsx } from '../lib/exporters';
import { formatIndonesianDate, sortAndNumberQuestions } from '../lib/helpers';
import { Assessment, Question, SchoolSettings } from '../types';
import { KopSurat } from './KopSurat';

interface KisiKisiViewProps {
  assessment: Assessment;
  questions: Question[];
  settings: SchoolSettings;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function KisiKisiView({
  assessment,
  questions,
  settings,
  onNotify,
}: KisiKisiViewProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const numbered = useMemo(() => sortAndNumberQuestions(questions), [questions]);
  const id = assessment.identity;

  const doExport = async (fmt: 'docx' | 'pdf' | 'xlsx') => {
    setBusy(fmt);
    try {
      if (fmt === 'docx') await exportToDocx(assessment, questions, settings, 'kisikisi');
      else if (fmt === 'pdf') await exportToPdf(assessment, questions, settings, 'kisikisi');
      else await exportToXlsx(assessment, questions, settings, 'kisikisi');
      onNotify(`Kisi-kisi berhasil diekspor ke .${fmt.toUpperCase()}.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengekspor kisi-kisi.', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">Langkah 10 · Otomatis Sinkron dari Butir Soal</p>
          <h1 className="font-display text-2xl font-semibold text-[#0B1F3A] mt-0.5">
            Kisi-Kisi Penulisan Soal
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Setiap baris kisi-kisi ditarik langsung dari {numbered.length} butir soal aktif sehingga
            nomor soal, indikator, dan level kognitif dijamin konsisten.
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
            {busy === 'docx' ? 'Menyusun...' : 'Word (.docx)'}
          </button>
          <button
            type="button"
            disabled={!!busy || numbered.length === 0}
            onClick={() => void doExport('pdf')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0B1F3A] bg-white border border-[#DCE3EC] rounded-lg hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {busy === 'pdf' ? 'Menyusun...' : 'PDF (.pdf)'}
          </button>
          <button
            type="button"
            disabled={!!busy || numbered.length === 0}
            onClick={() => void doExport('xlsx')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0B1F3A] bg-white border border-[#DCE3EC] rounded-lg hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {busy === 'xlsx' ? 'Menyusun...' : 'Excel (.xlsx)'}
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

      <div className="print-sheet bg-white border border-[#DCE3EC] rounded-xl p-6 sm:p-10 exam-paper overflow-x-auto">
        <KopSurat
          settings={settings}
          documentTitle={id.fullDocumentTitle}
          subtitle="KISI-KISI PENULISAN SOAL"
          includeLogo={assessment.exportPrefs.includeLogo}
        />

        <table className="w-full text-[9.5pt] mb-4">
          <tbody>
            <tr>
              <td className="font-bold py-0.5 w-36">Satuan Pendidikan</td>
              <td className="py-0.5">: {settings.schoolName}</td>
              <td className="font-bold py-0.5 w-32">Tahun Ajaran</td>
              <td className="py-0.5">: {id.academicYear}</td>
            </tr>
            <tr>
              <td className="font-bold py-0.5">Mata Pelajaran</td>
              <td className="py-0.5">: {id.subject}</td>
              <td className="font-bold py-0.5">Kurikulum</td>
              <td className="py-0.5">: {id.curriculum}</td>
            </tr>
            <tr>
              <td className="font-bold py-0.5">Kelas / Semester</td>
              <td className="py-0.5">
                : {id.grade} / {id.semester}
              </td>
              <td className="font-bold py-0.5">Jumlah Soal</td>
              <td className="py-0.5">: {numbered.length} butir</td>
            </tr>
          </tbody>
        </table>

        {numbered.length === 0 ? (
          <p className="text-center text-sm font-sans text-slate-500 py-14 border border-dashed border-slate-200 rounded-lg">
            Belum ada soal yang dihasilkan. Susun soal terlebih dahulu agar kisi-kisi terisi otomatis.
          </p>
        ) : (
          <table className="w-full text-[8.8pt] border border-slate-800">
            <thead>
              <tr className="bg-[#0B1F3A] text-white text-center">
                <th className="border border-slate-800 px-2 py-2 w-8">No</th>
                <th className="border border-slate-800 px-2 py-2 w-[20%]">Tujuan Pembelajaran</th>
                <th className="border border-slate-800 px-2 py-2 w-[14%]">Materi</th>
                <th className="border border-slate-800 px-2 py-2 w-[28%]">Indikator Soal</th>
                <th className="border border-slate-800 px-2 py-2 w-12">Level Kognitif</th>
                <th className="border border-slate-800 px-2 py-2 w-[12%]">Bentuk Soal</th>
                <th className="border border-slate-800 px-2 py-2 w-12">No. Soal</th>
                <th className="border border-slate-800 px-2 py-2 w-16">Tingkat Kesulitan</th>
              </tr>
            </thead>
            <tbody>
              {numbered.map((q, idx) => (
                <tr key={q.id} className="align-top">
                  <td className="border border-slate-700 px-1.5 py-1.5 text-center tabular-nums">
                    {idx + 1}
                  </td>
                  <td className="border border-slate-700 px-2 py-1.5">
                    {q.tujuanPembelajaran || '-'}
                  </td>
                  <td className="border border-slate-700 px-2 py-1.5">{q.materi || '-'}</td>
                  <td className="border border-slate-700 px-2 py-1.5">{q.indikatorSoal || '-'}</td>
                  <td className="border border-slate-700 px-1.5 py-1.5 text-center font-bold">
                    {q.cognitiveLevel}
                  </td>
                  <td className="border border-slate-700 px-1.5 py-1.5 text-center">
                    {QUESTION_TYPE_META[q.type].label}
                  </td>
                  <td className="border border-slate-700 px-1.5 py-1.5 text-center font-bold tabular-nums">
                    {q.displayNumber}
                  </td>
                  <td className="border border-slate-700 px-1.5 py-1.5 text-center">
                    {q.difficulty}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {/* Signature block */}
        <div className="grid grid-cols-2 gap-8 mt-10 text-[9.5pt] print-avoid-break">
          <div>
            <p>Mengetahui,</p>
            <p>Kepala {settings.schoolName}</p>
            <div className="h-16" />
            <p className="font-bold underline">{settings.principalName || '...........................'}</p>
            <p>NIP. {settings.principalNip || '-'}</p>
          </div>
          <div className="pl-8">
            <p>Darmaraja, {formatIndonesianDate(id.examDate)}</p>
            <p>Guru Mata Pelajaran,</p>
            <div className="h-16" />
            <p className="font-bold underline">{id.authorName || '...........................'}</p>
            <p>NIP. {id.authorNip || '-'}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
