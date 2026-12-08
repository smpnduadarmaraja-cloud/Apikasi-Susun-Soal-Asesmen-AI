import { useState } from 'react';
import { Download, Loader2, PackageCheck, Sliders } from 'lucide-react';
import {
  ExportDocType,
  ExportFormat,
  exportToDocx,
  exportToPdf,
  exportToXlsx,
} from '../lib/exporters';
import { Assessment, ExportPreferences, Question, SchoolSettings } from '../types';

interface ExportViewProps {
  assessment: Assessment;
  questions: Question[];
  settings: SchoolSettings;
  readOnly: boolean;
  onChangeExportPrefs: (next: ExportPreferences) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const DOC_LIST: {
  id: Exclude<ExportDocType, 'paket_lengkap'>;
  title: string;
  desc: string;
  formats: ExportFormat[];
}[] = [
  {
    id: 'naskah',
    title: 'Naskah Soal Asesmen',
    desc: 'Halaman identitas, kop sekolah, petunjuk umum, dan Bagian I–VI berurutan siap cetak.',
    formats: ['docx', 'pdf', 'xlsx'],
  },
  {
    id: 'kunci',
    title: 'Kunci Jawaban',
    desc: 'Kunci lengkap PG, PGK, Benar-Salah, Menjodohkan, Isian Singkat (+ alternatif), & jawaban ideal Uraian.',
    formats: ['docx', 'pdf', 'xlsx'],
  },
  {
    id: 'kisikisi',
    title: 'Kisi-Kisi Soal',
    desc: 'Tabel kisi-kisi resmi (No, TP, Materi, Indikator, Level Kognitif, Bentuk, No. Soal, Kesulitan).',
    formats: ['docx', 'pdf', 'xlsx'],
  },
  {
    id: 'kartu',
    title: 'Kartu Soal',
    desc: 'Satu kartu soal per butir berisi 15 komponen administrasi asesmen lengkap.',
    formats: ['docx', 'pdf'],
  },
  {
    id: 'penskoran',
    title: 'Pedoman Penskoran & Rubrik',
    desc: 'Skor tiap bentuk soal, rubrik penilaian uraian terstruktur, dan rumus konversi nilai 0–100.',
    formats: ['docx', 'pdf', 'xlsx'],
  },
  {
    id: 'rekap',
    title: 'Rekapitulasi Komposisi Soal',
    desc: 'Ringkasan distribusi bentuk soal, tingkat kesulitan, dan level kognitif C1–C6 (target vs aktual).',
    formats: ['docx', 'pdf', 'xlsx'],
  },
  {
    id: 'validasi',
    title: 'Laporan Hasil Validasi Soal',
    desc: 'Laporan penelaahan 9 aspek per butir dengan status Sesuai, Perlu diperiksa, atau Perlu diperbaiki.',
    formats: ['docx', 'pdf', 'xlsx'],
  },
];

export function ExportView({
  assessment,
  questions,
  settings,
  readOnly,
  onChangeExportPrefs,
  onNotify,
}: ExportViewProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const prefs = assessment.exportPrefs;

  const runExport = async (docType: ExportDocType, format: ExportFormat) => {
    if (questions.length === 0) {
      onNotify('Belum ada soal untuk diekspor. Susun soal terlebih dahulu.', 'error');
      return;
    }
    const key = `${docType}_${format}`;
    setBusyKey(key);
    try {
      if (format === 'docx') await exportToDocx(assessment, questions, settings, docType);
      else if (format === 'pdf') await exportToPdf(assessment, questions, settings, docType);
      else await exportToXlsx(assessment, questions, settings, docType);
      onNotify(`Dokumen berhasil diunduh dalam format .${format.toUpperCase()}.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengekspor dokumen.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const patch = (p: Partial<ExportPreferences>) => {
    onChangeExportPrefs({ ...prefs, ...p });
  };

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs text-slate-500">Langkah 12 · Word (.docx), PDF (.pdf), Excel (.xlsx)</p>
        <h1 className="font-display text-2xl font-semibold text-[#0B1F3A] mt-0.5">
          Ekspor Dokumen Resmi
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Ukuran kertas A4 dengan kop resmi SMP Negeri 2 Darmaraja, header/footer profesional,
          margin fleksibel, dan nomor halaman otomatis.
        </p>
      </div>

      {/* Paket Lengkap CTA */}
      <div className="bg-[#0B1F3A] text-white rounded-xl p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs text-[#D4AF5A] font-medium mb-1">
            <PackageCheck className="w-4 h-4" />
            Paket Lengkap Perangkat Asesmen
          </div>
          <h2 className="font-display text-xl font-semibold">
            Gabungan Seluruh Dokumen ({questions.length} Soal)
          </h2>
          <p className="text-xs sm:text-sm text-slate-200 mt-1 leading-relaxed">
            Menggabungkan Naskah Soal, Kisi-Kisi, Kunci Jawaban, Pedoman Penskoran & Rubrik,
            Rekapitulasi Komposisi, Laporan Validasi, serta Kartu Soal ke dalam satu file siap arsip.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {(['docx', 'pdf', 'xlsx'] as ExportFormat[]).map((fmt) => {
            const key = `paket_lengkap_${fmt}`;
            const active = busyKey === key;
            return (
              <button
                key={fmt}
                type="button"
                disabled={!!busyKey || questions.length === 0}
                onClick={() => void runExport('paket_lengkap', fmt)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg disabled:opacity-40 whitespace-nowrap transition-colors ${
                  fmt === 'docx'
                    ? 'bg-[#D4AF5A] text-[#0B1F3A] hover:bg-[#E0BE6F]'
                    : 'bg-white/15 text-white hover:bg-white/25'
                }`}
              >
                {active ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                Paket .{fmt.toUpperCase()}
              </button>
            );
          })}
        </div>
      </div>

      {/* Layout & Page Setup Settings */}
      <div className="bg-white border border-[#DCE3EC] rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2 pb-3 border-b border-[#DCE3EC]">
          <Sliders className="w-4 h-4 text-[#1E40AF]" />
          <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
            Pengaturan Tata Letak Kertas A4 (210 × 297 mm)
          </h2>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
          <div>
            <label className="block text-xs text-slate-600 mb-1">Margin Atas (mm)</label>
            <input
              type="number"
              min={5}
              max={45}
              disabled={readOnly}
              value={prefs.marginTopMm}
              onChange={(e) => patch({ marginTopMm: Math.max(5, Math.min(45, Number(e.target.value) || 15)) })}
              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#DCE3EC] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Margin Bawah (mm)</label>
            <input
              type="number"
              min={5}
              max={45}
              disabled={readOnly}
              value={prefs.marginBottomMm}
              onChange={(e) => patch({ marginBottomMm: Math.max(5, Math.min(45, Number(e.target.value) || 15)) })}
              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#DCE3EC] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Margin Kiri (mm)</label>
            <input
              type="number"
              min={5}
              max={45}
              disabled={readOnly}
              value={prefs.marginLeftMm}
              onChange={(e) => patch({ marginLeftMm: Math.max(5, Math.min(45, Number(e.target.value) || 18)) })}
              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#DCE3EC] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Margin Kanan (mm)</label>
            <input
              type="number"
              min={5}
              max={45}
              disabled={readOnly}
              value={prefs.marginRightMm}
              onChange={(e) => patch({ marginRightMm: Math.max(5, Math.min(45, Number(e.target.value) || 15)) })}
              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#DCE3EC] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Font Standar</label>
            <select
              disabled={readOnly}
              value={prefs.fontFamily}
              onChange={(e) =>
                patch({ fontFamily: e.target.value as ExportPreferences['fontFamily'] })
              }
              className="w-full px-2.5 py-1.5 text-xs border border-[#DCE3EC] rounded-md bg-white"
            >
              <option value="Times New Roman">Times New Roman</option>
              <option value="Georgia">Georgia</option>
              <option value="Calibri">Calibri</option>
              <option value="Arial">Arial</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Ukuran Font (pt)</label>
            <input
              type="number"
              min={9}
              max={13}
              step="0.5"
              disabled={readOnly}
              value={prefs.fontSizePt}
              onChange={(e) => patch({ fontSizePt: Math.max(9, Math.min(13, Number(e.target.value) || 11)) })}
              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#DCE3EC] rounded-md"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-2 text-xs text-slate-700">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              disabled={readOnly}
              checked={prefs.includeLogo}
              onChange={(e) => patch({ includeLogo: e.target.checked })}
              className="rounded border-slate-300 text-[#1E40AF]"
            />
            Sertakan lambang sekolah pada kop surat
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              disabled={readOnly}
              checked={prefs.includeHeaderFooter}
              onChange={(e) => patch({ includeHeaderFooter: e.target.checked })}
              className="rounded border-slate-300 text-[#1E40AF]"
            />
            Sertakan header & footer dokumen
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              disabled={readOnly}
              checked={prefs.includePageNumbers}
              onChange={(e) => patch({ includePageNumbers: e.target.checked })}
              className="rounded border-slate-300 text-[#1E40AF]"
            />
            Nomor halaman otomatis
          </label>
        </div>
      </div>

      {/* Individual Documents Matrix */}
      <div className="bg-white border border-[#DCE3EC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#DCE3EC]">
          <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
            Ekspor Dokumen Terpisah
          </h2>
        </div>
        <div className="divide-y divide-slate-100">
          {DOC_LIST.map((item) => (
            <div
              key={item.id}
              className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[#F7F9FC] transition-colors"
            >
              <div className="min-w-0">
                <p className="font-medium text-sm text-[#0B1F3A]">{item.title}</p>
                <p className="text-xs text-slate-500 mt-0.5">{item.desc}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {item.formats.map((fmt) => {
                  const key = `${item.id}_${fmt}`;
                  const active = busyKey === key;
                  return (
                    <button
                      key={fmt}
                      type="button"
                      disabled={!!busyKey || questions.length === 0}
                      onClick={() => void runExport(item.id, fmt)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0B1F3A] bg-white border border-[#DCE3EC] rounded-md hover:border-[#1E40AF] hover:text-[#1E40AF] disabled:opacity-40 whitespace-nowrap"
                    >
                      {active ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      {fmt === 'docx' ? 'Word' : fmt === 'pdf' ? 'PDF' : 'Excel'}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
