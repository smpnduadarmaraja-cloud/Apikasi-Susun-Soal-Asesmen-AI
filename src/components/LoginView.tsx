import { useState } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  ExternalLink,
  FileText,
  Info,
  Layers,
  ShieldCheck,
  X,
} from 'lucide-react';
import { SCHOOL_CAMPUS_URL, SCHOOL_CREST_URL, SCHOOL_OFFICIAL } from '../constants';

export interface AuthNotice {
  message: string;
  tone: 'warning' | 'error';
  suggestNewTab?: boolean;
}

interface LoginViewProps {
  onSignIn: () => Promise<void>;
  notice: AuthNotice | null;
  onDismissNotice?: () => void;
}

export function LoginView({ onSignIn, notice, onDismissNotice }: LoginViewProps) {
  const [loading, setLoading] = useState(false);
  const [heroError, setHeroError] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const [isInIframe] = useState(() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  });
  const currentUrl = typeof window !== 'undefined' ? window.location.href : '';

  const handleClick = async () => {
    if (loading) return;
    setLoading(true);
    try {
      await onSignIn();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F9FC] grid grid-cols-1 lg:grid-cols-12 items-stretch">
      {/* Left editorial school visual panel */}
      <div className="relative hidden lg:flex lg:col-span-7 bg-[#0B1F3A] flex-col justify-between overflow-hidden">
        {!heroError ? (
          <img
            src={SCHOOL_CAMPUS_URL}
            alt="Suasana belajar dan perpustakaan SMP Negeri 2 Darmaraja"
            referrerPolicy="no-referrer"
            onError={() => setHeroError(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#071426] via-[#0B1F3A] to-[#1D3E6E]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#071426]/95 via-[#0B1F3A]/55 to-[#071426]/40" />

        <div className="relative z-10 p-10 flex items-center gap-4">
          <div className="w-12 h-12 rounded-lg bg-white p-1.5 shrink-0 flex items-center justify-center">
            {!logoError ? (
              <img
                src={SCHOOL_CREST_URL}
                alt="Logo SMP Negeri 2 Darmaraja"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-full h-full object-contain"
              />
            ) : (
              <span className="font-display font-bold text-xs text-[#0B1F3A]">SMPN 2</span>
            )}
          </div>
          <div className="text-white">
            <p className="text-xs text-slate-200 tracking-wide">
              {SCHOOL_OFFICIAL.governmentHeader} · {SCHOOL_OFFICIAL.departmentHeader}
            </p>
            <p className="font-display font-semibold text-base tracking-tight">
              {SCHOOL_OFFICIAL.schoolName}
            </p>
          </div>
        </div>

        <div className="relative z-10 p-10 max-w-2xl">
          <h1 className="font-display text-3xl xl:text-4xl font-semibold text-white leading-tight mb-4">
            Aplikasi Penyusunan Soal Asesmen Sumatif Berbantuan AI
          </h1>
          <p className="text-sm xl:text-base text-slate-200 leading-relaxed mb-8">
            Dirancang khusus bagi Wakil Kepala Sekolah Bidang Kurikulum dan seluruh guru SMP
            Negeri 2 Darmaraja untuk mengubah dokumen ATP serta materi pembelajaran menjadi
            perangkat asesmen resmi siap cetak.
          </p>

          <div className="grid grid-cols-3 gap-6 border-t border-white/20 pt-6 text-white">
            <div>
              <p className="font-mono text-2xl font-semibold tabular-nums text-[#D4AF5A]">6</p>
              <p className="text-xs text-slate-200 mt-1">Bentuk soal lengkap (PG hingga Uraian)</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold tabular-nums text-[#D4AF5A]">OCR</p>
              <p className="text-xs text-slate-200 mt-1">Baca DOCX, PDF, XLSX, PPTX, TXT & pindaian</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold tabular-nums text-[#D4AF5A]">A4</p>
              <p className="text-xs text-slate-200 mt-1">Ekspor resmi Word, PDF & Excel</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Sign-in Form Column */}
      <div className="lg:col-span-5 flex flex-col justify-between bg-white px-6 py-10 sm:px-12 lg:px-14 border-l border-[#DCE3EC]">
        <div className="flex items-center gap-3 lg:invisible">
          <div className="w-10 h-10 rounded-lg border border-[#DCE3EC] p-1 bg-white">
            <img
              src={SCHOOL_CREST_URL}
              alt="Logo SMPN 2 Darmaraja"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <p className="font-display font-semibold text-sm text-[#0B1F3A]">
              SMP Negeri 2 Darmaraja
            </p>
            <p className="text-xs text-slate-500">Kabupaten Sumedang</p>
          </div>
        </div>

        <div className="w-full max-w-md mx-auto my-10">
          <p className="text-xs font-medium text-[#A17822] mb-2">Portal Kurikulum & Guru</p>
          <h2 className="font-display text-2xl font-semibold text-[#0B1F3A] mb-2">
            Masuk ke Ruang Kerja Asesmen
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed mb-8">
            Gunakan akun Google resmi Anda untuk menyimpan arsip asesmen, sumber materi, kisi-kisi,
            dan kartu soal secara otomatis di cloud sekolah.
          </p>

          {notice && (
            <div
              role="status"
              className={`mb-6 p-3.5 rounded-lg border text-xs leading-relaxed ${
                notice.tone === 'warning'
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-red-200 bg-red-50 text-red-800'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {notice.tone === 'warning' ? (
                  <Info className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-700 mt-0.5 shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-medium mb-0.5">
                    {notice.tone === 'warning'
                      ? 'Login Google belum selesai'
                      : 'Gagal masuk dengan Google'}
                  </p>
                  <p>{notice.message}</p>
                  {(notice.suggestNewTab || isInIframe) && currentUrl && (
                    <a
                      href={currentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center gap-1.5 mt-2 font-medium underline underline-offset-2 ${
                        notice.tone === 'warning'
                          ? 'text-amber-950 hover:text-amber-800'
                          : 'text-red-900 hover:text-red-700'
                      }`}
                    >
                      <span>Buka aplikasi di tab baru</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
                {onDismissNotice && (
                  <button
                    type="button"
                    onClick={onDismissNotice}
                    aria-label="Tutup pemberitahuan"
                    className="p-0.5 rounded opacity-70 hover:opacity-100 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleClick}
            disabled={loading}
            className="w-full flex items-center justify-center gap-3 px-5 py-3.5 rounded-lg bg-[#0B1F3A] hover:bg-[#132D52] disabled:opacity-60 text-white font-medium text-sm transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#FFFFFF"
                d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.48-1.69 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.88s2.59-5.88 5.76-5.88c1.81 0 3.02.77 3.71 1.44l2.53-2.45C16.79 4.15 14.69 3.2 12.17 3.2 7.21 3.2 3.2 7.22 3.2 12.17s4.01 8.97 8.97 8.97c5.18 0 8.61-3.64 8.61-8.77 0-.59-.06-1.04-.14-1.27z"
              />
            </svg>
            <span>{loading ? 'Menunggu jendela login Google...' : 'Masuk dengan Akun Google'}</span>
          </button>

          {isInIframe && currentUrl && !notice && (
            <p className="mt-3 text-[11px] text-slate-500 text-center leading-relaxed">
              Jendela pop-up tidak muncul di tampilan pratinjau?{' '}
              <a
                href={currentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#1E40AF] font-medium hover:underline inline-flex items-center gap-0.5"
              >
                Buka di tab baru
                <ExternalLink className="w-3 h-3" />
              </a>
            </p>
          )}

          <div className="mt-10 pt-8 border-t border-[#DCE3EC] space-y-4">
            <div className="flex items-start gap-3">
              <FileText className="w-4 h-4 text-[#1E40AF] mt-0.5 shrink-0" />
              <p className="text-xs text-slate-600 leading-relaxed">
                <strong className="text-slate-800">Berbasis Sumber Materi:</strong> Soal disusun
                langsung dari dokumen ATP, TP, dan bahan ajar yang Anda unggah.
              </p>
            </div>
            <div className="flex items-start gap-3">
              <Layers className="w-4 h-4 text-[#1E40AF] mt-0.5 shrink-0" />
              <p className="text-xs text-slate-600 leading-relaxed">
                <strong className="text-slate-800">Sinkronisasi Otomatis:</strong> Naskah soal,
                kisi-kisi, kunci jawaban, rubrik, dan kartu soal selalu konsisten.
              </p>
            </div>
            <div className="flex items-start gap-3">
              <BookOpenCheck className="w-4 h-4 text-[#1E40AF] mt-0.5 shrink-0" />
              <p className="text-xs text-slate-600 leading-relaxed">
                <strong className="text-slate-800">Validasi 9 Aspek:</strong> Pemeriksaan otomatis
                kesesuaian ATP, ketepatan kunci, ambiguitas, duplikasi, dan level Bloom.
              </p>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-[#1E40AF] mt-0.5 shrink-0" />
              <p className="text-xs text-slate-600 leading-relaxed">
                <strong className="text-slate-800">Hak Akses Terkontrol:</strong> Mendukung peran
                Wakasek Kurikulum, Guru Mata Pelajaran, dan Penelaah Soal.
              </p>
            </div>
          </div>
        </div>

        <p className="text-[11px] text-slate-500 leading-relaxed">
          {SCHOOL_OFFICIAL.schoolAddress}
        </p>
      </div>
    </div>
  );
}
