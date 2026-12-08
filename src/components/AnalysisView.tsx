import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BrainCircuit,
  FileWarning,
  Link2,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { analyzeSourcesWithAI } from '../lib/api';
import { formatShortDate } from '../lib/helpers';
import { Assessment, NavSection, SourceAnalysis, SourceMaterial } from '../types';

interface AnalysisViewProps {
  assessment: Assessment;
  selectedSources: SourceMaterial[];
  readOnly: boolean;
  onSaveAnalysis: (analysis: SourceAnalysis) => Promise<void>;
  onNavigate: (section: NavSection) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function AnalysisView({
  assessment,
  selectedSources,
  readOnly,
  onSaveAnalysis,
  onNavigate,
  onNotify,
}: AnalysisViewProps) {
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validSources = selectedSources.filter((s) => s.status === 'success' && s.extractedText.trim().length > 0);
  const analysis = assessment.analysis;

  const handleAnalyze = async () => {
    if (validSources.length === 0) {
      setError('Pilih minimal satu dokumen sumber materi yang berhasil dibaca di menu Sumber Materi.');
      return;
    }
    setAnalyzing(true);
    setError(null);
    try {
      const result = await analyzeSourcesWithAI({
        sources: validSources.map((s) => ({
          fileName: s.fileName,
          extractedText: s.extractedText,
        })),
        identity: assessment.identity,
        model: assessment.aiModel,
      });
      await onSaveAnalysis(result);
      onNotify('Analisis ATP dan sumber materi oleh AI berhasil disimpan.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menganalisis sumber materi.';
      setError(msg);
      onNotify(msg, 'error');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">Langkah 4 · Telaah ATP, TP & Keterkaitan Materi</p>
          <h1 className="font-display text-2xl font-semibold text-[#0B1F3A] mt-0.5">
            Analisis ATP dan Sumber Materi
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            AI hanya membaca dan memetakan isi dokumen yang Anda unggah tanpa mengarang materi di
            luar sumber.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {!readOnly && (
            <button
              type="button"
              disabled={analyzing || validSources.length === 0}
              onClick={() => void handleAnalyze()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132D52] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Menganalisis...
                </>
              ) : analysis ? (
                <>
                  <RefreshCw className="w-4 h-4" />
                  Analisis Ulang AI
                </>
              ) : (
                <>
                  <BrainCircuit className="w-4 h-4" />
                  ANALISIS SUMBER MATERI DENGAN AI
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('komposisi')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1E40AF] rounded-lg hover:bg-[#1D4ED8] whitespace-nowrap shrink-0"
          >
            Lanjut: Komposisi
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Selected sources bar */}
      <div className="bg-white border border-[#DCE3EC] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Dokumen Sumber Terpilih (<span className="font-mono tabular-nums">{validSources.length}</span> file valid)
          </p>
          {validSources.length === 0 ? (
            <p className="text-sm text-amber-700 mt-1">
              Belum ada sumber materi terpilih. Silakan unggah atau centang dokumen di menu Sumber Materi.
            </p>
          ) : (
            <p className="text-sm text-[#0B1F3A] mt-1">
              {validSources.map((s) => s.fileName).join(' · ')}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => onNavigate('sumber')}
          className="text-xs font-medium text-[#1E40AF] hover:underline whitespace-nowrap shrink-0"
        >
          Ubah pilihan sumber
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-sm text-red-800">
          {error}
        </div>
      )}

      {!analysis ? (
        <div className="bg-white border border-[#DCE3EC] rounded-xl px-6 py-16 text-center">
          <BrainCircuit className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
            Belum Ada Hasil Analisis Sumber Materi
          </h2>
          <p className="text-sm text-slate-500 max-w-lg mx-auto mt-1 mb-6">
            Klik tombol analisis untuk memetakan ATP, tujuan pembelajaran, lingkup materi, konsep
            penting, indikator, keterkaitan antardokumen, duplikasi, serta peringatan kekurangan
            materi sebelum menyusun soal.
          </p>
          {!readOnly && (
            <button
              type="button"
              disabled={analyzing || validSources.length === 0}
              onClick={() => void handleAnalyze()}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132D52] disabled:opacity-50"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Membaca seluruh dokumen...
                </>
              ) : (
                'ANALISIS SUMBER MATERI DENGAN AI'
              )}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* General summary */}
          <div className="bg-white border border-[#DCE3EC] rounded-xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#DCE3EC]">
              <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
                Ringkasan Umum Basis Referensi
              </h2>
              <p className="text-xs text-slate-500">
                Dianalisis {formatShortDate(analysis.analyzedAt)} · Model {analysis.modelUsed}
              </p>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed mt-4 whitespace-pre-line">
              {analysis.ringkasanUmum || 'Tidak ada ringkasan.'}
            </p>
          </div>

          {/* Warnings / gaps / contradictions */}
          {analysis.peringatanKekurangan && analysis.peringatanKekurangan.length > 0 && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-6">
              <div className="flex items-center gap-2 mb-3">
                <AlertTriangle className="w-4 h-4 text-amber-700" />
                <h2 className="font-display text-sm font-semibold text-amber-900">
                  Pemberitahuan Kekurangan / Pertentangan / Duplikasi Materi ({analysis.peringatanKekurangan.length})
                </h2>
              </div>
              <ul className="divide-y divide-amber-200/70 text-sm">
                {analysis.peringatanKekurangan.map((w, i) => (
                  <li key={i} className="py-2.5 first:pt-0 last:pb-0">
                    <span className="font-semibold text-amber-900 capitalize">{w.tipe}</span>
                    <span className="mx-1.5 text-amber-600">·</span>
                    <span className="text-xs text-amber-800">{w.sumberTerkait}</span>
                    <p className="text-xs text-amber-900/90 mt-0.5 leading-relaxed">{w.pesan}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Core curriculum lists */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ListSection title="Alur Tujuan Pembelajaran (ATP)" items={analysis.atp} />
            <ListSection title="Tujuan Pembelajaran (TP)" items={analysis.tujuanPembelajaran} />
            <ListSection title="Lingkup Materi" items={analysis.lingkupMateri} />
            <ListSection title="Konsep Penting" items={analysis.konsepPenting} />
            <ListSection title="Indikator Pembelajaran" items={analysis.indikatorPembelajaran} />
            <ListSection title="Kompetensi yang Ditargetkan" items={analysis.kompetensiTarget} />
          </div>

          {/* Topic grouping */}
          <div className="bg-white border border-[#DCE3EC] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#DCE3EC]">
              <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
                Pengelompokan Materi Berdasarkan Topik
              </h2>
            </div>
            {analysis.kelompokTopik.length === 0 ? (
              <p className="px-6 py-6 text-xs text-slate-500">Belum ada kelompok topik teridentifikasi.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F7F9FC] border-b border-[#DCE3EC] text-slate-500">
                      <th className="py-3 px-6 w-1/4">Topik</th>
                      <th className="py-3 px-4 w-2/5">Ringkasan & Subtopik</th>
                      <th className="py-3 px-6">Sumber Dokumen</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {analysis.kelompokTopik.map((t, i) => (
                      <tr key={i}>
                        <td className="py-3.5 px-6 align-top font-semibold text-[#0B1F3A]">
                          {t.topik}
                        </td>
                        <td className="py-3.5 px-4 align-top text-slate-700 space-y-1">
                          <p className="leading-relaxed">{t.ringkasan}</p>
                          {t.subtopik?.length > 0 && (
                            <p className="text-slate-500">
                              Subtopik: {t.subtopik.join(' · ')}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-6 align-top text-slate-600">
                          {t.sumberDokumen?.join(', ') || '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Cross-document links & repeated materials */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#DCE3EC] rounded-xl p-6">
              <div className="flex items-center gap-2 pb-3 border-b border-[#DCE3EC]">
                <Link2 className="w-4 h-4 text-[#1E40AF]" />
                <h2 className="font-display text-sm font-semibold text-[#0B1F3A]">
                  Keterkaitan Antardokumen
                </h2>
              </div>
              {analysis.keterkaitanDokumen.length === 0 ? (
                <p className="text-xs text-slate-500 mt-4">
                  Tidak ada pemetaan lintas dokumen (unggah lebih dari 1 dokumen untuk melihat relasi).
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 mt-3 text-xs">
                  {analysis.keterkaitanDokumen.map((k, i) => (
                    <li key={i} className="py-2.5">
                      <p className="font-medium text-slate-800">
                        {k.dokumenA} ↔ {k.dokumenB}
                      </p>
                      <p className="text-slate-600 mt-0.5 leading-relaxed">{k.keterkaitan}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="bg-white border border-[#DCE3EC] rounded-xl p-6">
              <div className="flex items-center gap-2 pb-3 border-b border-[#DCE3EC]">
                <FileWarning className="w-4 h-4 text-slate-600" />
                <h2 className="font-display text-sm font-semibold text-[#0B1F3A]">
                  Deteksi Materi Sama / Berulang
                </h2>
              </div>
              {analysis.materiBerulang.length === 0 ? (
                <p className="text-xs text-slate-500 mt-4">
                  Tidak ditemukan pengulangan materi yang signifikan di antara sumber terpilih.
                </p>
              ) : (
                <ul className="list-disc pl-5 mt-3 space-y-1.5 text-xs text-slate-700">
                  {analysis.materiBerulang.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ListSection({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="bg-white border border-[#DCE3EC] rounded-xl p-6">
      <div className="flex items-center justify-between pb-3 border-b border-[#DCE3EC]">
        <h2 className="font-display text-sm font-semibold text-[#0B1F3A]">{title}</h2>
        <span className="font-mono text-xs text-slate-400 tabular-nums">{items?.length || 0}</span>
      </div>
      {!items || items.length === 0 ? (
        <p className="text-xs text-slate-500 mt-4">Tidak ditemukan secara eksplisit pada dokumen sumber.</p>
      ) : (
        <ol className="mt-3 space-y-2 text-xs text-slate-700 leading-relaxed list-decimal pl-5">
          {items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ol>
      )}
    </div>
  );
}
