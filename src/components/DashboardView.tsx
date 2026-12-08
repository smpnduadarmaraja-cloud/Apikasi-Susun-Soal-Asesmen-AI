import {
  ArrowRight,
  Check,
  FilePlus2,
  FolderOpen,
  Upload,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  COGNITIVE_LEVELS,
  QUESTION_TYPE_META,
  QUESTION_TYPE_ORDER,
  WORKFLOW_STEPS,
} from '../constants';
import { formatShortDate, getTimestampMs } from '../lib/helpers';
import { Assessment, NavSection, Question, SourceMaterial, UserProfile } from '../types';

interface DashboardViewProps {
  profile: UserProfile;
  assessments: Assessment[];
  sources: SourceMaterial[];
  activeAssessment: Assessment | null;
  activeQuestions: Question[];
  onNavigate: (section: NavSection) => void;
  onCreateAssessment: () => void;
  onSelectAssessment: (assessment: Assessment) => void;
}

const STATUS_LABELS: Record<string, string> = {
  draft: 'Draf',
  generated: 'Soal Tersusun',
  validated: 'Tervalidasi',
  final: 'Siap Cetak',
  locked: 'Terkunci',
};

export function DashboardView({
  profile,
  assessments,
  sources,
  activeAssessment,
  activeQuestions,
  onNavigate,
  onCreateAssessment,
  onSelectAssessment,
}: DashboardViewProps) {
  const totalQuestionsAll = assessments.reduce(
    (sum, a) => sum + (a.id === activeAssessment?.id ? activeQuestions.length : a.questionCount || 0),
    0
  );
  const validSourcesCount = sources.filter((s) => s.status === 'success').length;
  // Each assessment with >= 1 question represents a complete multi-document set (Naskah, Kisi-kisi, Kunci, Kartu, Rekap)
  const storedDocumentsCount =
    validSourcesCount +
    assessments.reduce((sum, a) => {
      const qCount = a.id === activeAssessment?.id ? activeQuestions.length : a.questionCount || 0;
      return sum + (qCount > 0 ? 5 : 1);
    }, 0);

  const recentAssessments = [...assessments]
    .sort((a, b) => getTimestampMs(b.updatedAt) - getTimestampMs(a.updatedAt))
    .slice(0, 6);

  const typeChartData = QUESTION_TYPE_ORDER.map((t) => ({
    name: QUESTION_TYPE_META[t].shortLabel,
    Target: activeAssessment?.composition?.rows?.[t]?.count ?? 0,
    Aktual: activeQuestions.filter((q) => q.type === t).length,
  }));

  const bloomChartData = COGNITIVE_LEVELS.map((c) => ({
    name: c.code,
    label: c.label,
    Aktual: activeQuestions.filter((q) => q.cognitiveLevel === c.code).length,
  }));

  const completedStepSet = new Set<number>();
  if (activeAssessment) {
    completedStepSet.add(1);
    if (activeAssessment.identity.subject && activeAssessment.identity.authorName) {
      completedStepSet.add(2);
    }
    if (activeAssessment.sourceIds.length > 0) completedStepSet.add(3);
    if (activeAssessment.analysis) completedStepSet.add(4);
    const totalComp = QUESTION_TYPE_ORDER.reduce(
      (a, t) => a + (activeAssessment.composition?.rows?.[t]?.count || 0),
      0
    );
    if (totalComp > 0) {
      completedStepSet.add(5);
      completedStepSet.add(6);
    }
    if (activeQuestions.length > 0) {
      completedStepSet.add(7);
      completedStepSet.add(10);
      completedStepSet.add(11);
    }
    if (activeQuestions.some((q) => q.approved || q.locked)) {
      completedStepSet.add(8);
    }
    if (activeAssessment.validationSummary) {
      completedStepSet.add(9);
    }
    if (activeAssessment.status === 'final' || activeAssessment.status === 'locked') {
      completedStepSet.add(12);
      completedStepSet.add(13);
    }
  }

  return (
    <div className="space-y-8">
      {/* Greeting & focal action */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#A17822] mb-1">
            SMP Negeri 2 Darmaraja · Kabupaten Sumedang
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#0B1F3A] tracking-tight">
            Selamat datang, {profile.displayName}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {activeAssessment
              ? `Asesmen aktif: ${activeAssessment.identity.subject} · Kelas ${activeAssessment.identity.grade} Semester ${activeAssessment.identity.semester} (${activeAssessment.identity.academicYear})`
              : 'Mulai dengan membuat asesmen baru atau membuka arsip perangkat soal yang tersimpan.'}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('sumber')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#0B1F3A] bg-white border border-[#DCE3EC] rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-4 h-4" />
            Unggah Materi
          </button>
          <button
            type="button"
            onClick={onCreateAssessment}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1E40AF] rounded-lg hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="w-4 h-4" />
            Buat Asesmen Baru
          </button>
        </div>
      </div>

      {/* 4 Required KPI Counters — Single clean hairline grid, zero nested cards */}
      <div className="bg-white border border-[#DCE3EC] rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[#DCE3EC]">
        <div className="p-6">
          <p className="text-xs font-medium text-slate-500">Asesmen Dibuat</p>
          <p className="font-mono text-3xl font-semibold text-[#0B1F3A] tabular-nums mt-2">
            {assessments.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {assessments.filter((a) => a.status === 'final' || a.status === 'validated').length}{' '}
            tervalidasi / siap cetak
          </p>
        </div>
        <div className="p-6">
          <p className="text-xs font-medium text-slate-500">Sumber Materi</p>
          <p className="font-mono text-3xl font-semibold text-[#0B1F3A] tabular-nums mt-2">
            {sources.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {validSourcesCount} dokumen terbaca aktif
          </p>
        </div>
        <div className="p-6">
          <p className="text-xs font-medium text-slate-500">Soal Dihasilkan</p>
          <p className="font-mono text-3xl font-semibold text-[#1E40AF] tabular-nums mt-2">
            {totalQuestionsAll}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {activeQuestions.length} butir pada proyek aktif
          </p>
        </div>
        <div className="p-6">
          <p className="text-xs font-medium text-slate-500">Dokumen Tersimpan</p>
          <p className="font-mono text-3xl font-semibold text-[#0B1F3A] tabular-nums mt-2">
            {storedDocumentsCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Materi, naskah, kisi-kisi, kunci & kartu
          </p>
        </div>
      </div>

      {/* Charts + Workflow split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Charts */}
        <div className="lg:col-span-7 bg-white border border-[#DCE3EC] rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#DCE3EC]">
              <div>
                <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
                  Distribusi Soal Proyek Aktif
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {activeAssessment
                    ? `${activeAssessment.identity.subject} · Target vs aktual per bentuk soal`
                    : 'Pilih atau buat asesmen untuk melihat grafik distribusi'}
                </p>
              </div>
              {activeAssessment && (
                <button
                  type="button"
                  onClick={() => onNavigate('komposisi')}
                  className="text-xs font-medium text-[#1E40AF] hover:underline whitespace-nowrap shrink-0"
                >
                  Atur komposisi
                </button>
              )}
            </div>

            <div className="h-56 mt-5">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={typeChartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#DCE3EC',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="Target" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Aktual" fill="#0B1F3A" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="mt-6 pt-5 border-t border-[#DCE3EC]">
            <p className="text-xs font-medium text-slate-600 mb-3">
              Sebaran Level Kognitif (Taksonomi Bloom Revisi C1–C6)
            </p>
            <div className="grid grid-cols-6 gap-2">
              {bloomChartData.map((b) => (
                <div key={b.name} className="text-center py-2 px-1 bg-[#F7F9FC] rounded-md">
                  <p className="font-mono text-sm font-semibold text-[#0B1F3A] tabular-nums">
                    {b.Aktual}
                  </p>
                  <p className="text-[11px] font-medium text-slate-600">{b.name}</p>
                  <p className="text-[10px] text-slate-400 truncate">{b.label}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: 13-Step Guided Workflow */}
        <div className="lg:col-span-5 bg-white border border-[#DCE3EC] rounded-xl p-6">
          <div className="flex items-center justify-between pb-4 border-b border-[#DCE3EC]">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
                Alur Penyusunan (13 Langkah)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {completedStepSet.size} dari 13 tahap selesai pada proyek aktif
              </p>
            </div>
          </div>
          <ol className="mt-4 divide-y divide-slate-100 max-h-[340px] overflow-y-auto pr-1">
            {WORKFLOW_STEPS.map((w) => {
              const done = completedStepSet.has(w.step);
              return (
                <li key={w.step}>
                  <button
                    type="button"
                    onClick={() => onNavigate(w.section)}
                    className="w-full flex items-center justify-between py-2 text-left hover:bg-[#F7F9FC] px-2 -mx-2 rounded-md transition-colors group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono font-semibold shrink-0 ${
                          done
                            ? 'bg-[#0B1F3A] text-white'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {done ? <Check className="w-3 h-3" /> : w.step}
                      </span>
                      <span
                        className={`text-xs truncate ${
                          done ? 'text-slate-800 font-medium' : 'text-slate-600'
                        }`}
                      >
                        {w.title}
                      </span>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-[#1E40AF] shrink-0 transition-colors" />
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      {/* Recent Assessments Activity Table */}
      <div className="bg-white border border-[#DCE3EC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#DCE3EC] flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
              Aktivitas Asesmen Terakhir
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Klik asesmen untuk melanjutkan penyusunan, editing, validasi, atau ekspor dokumen.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('arsip')}
            className="text-xs font-medium text-[#1E40AF] hover:underline whitespace-nowrap shrink-0"
          >
            Lihat semua arsip
          </button>
        </div>

        {recentAssessments.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <FolderOpen className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-700">Belum ada proyek asesmen tersimpan</p>
            <p className="text-xs text-slate-500 mt-1 mb-5">
              Buat asesmen pertama Anda, unggah ATP dan materi ajar, lalu susun 6 bentuk soal dengan bantuan AI.
            </p>
            <button
              type="button"
              onClick={onCreateAssessment}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132D52] transition-colors"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              Buat Asesmen Pertama
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DCE3EC] bg-[#F7F9FC] text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Mata Pelajaran & Judul</th>
                  <th className="py-3 px-4">Kelas / Sem</th>
                  <th className="py-3 px-4">Penyusun</th>
                  <th className="py-3 px-4 text-right">Soal</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Diperbarui</th>
                  <th className="py-3 px-6 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {recentAssessments.map((a) => {
                  const isActive = a.id === activeAssessment?.id;
                  const count = isActive ? activeQuestions.length : a.questionCount || 0;
                  return (
                    <tr
                      key={a.id}
                      className={`hover:bg-[#F7F9FC] transition-colors ${
                        isActive ? 'bg-[#EFF4FF]/60' : ''
                      }`}
                    >
                      <td className="py-3.5 px-6">
                        <p className="font-medium text-[#0B1F3A] text-sm">
                          {a.identity.subject || 'Tanpa Mapel'}
                          {isActive && (
                            <span className="ml-2 text-xs font-normal text-[#1E40AF]">(Aktif)</span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500 truncate max-w-xs">
                          {a.identity.fullDocumentTitle} · TA {a.identity.academicYear}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                        Kelas {a.identity.grade} / {a.identity.semester}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {a.identity.authorName || a.ownerName || '-'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-800">
                        {count}
                      </td>
                      <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                        <span
                          className={
                            a.status === 'final' || a.status === 'validated'
                              ? 'text-emerald-700 font-medium'
                              : a.status === 'locked'
                              ? 'text-amber-700 font-medium'
                              : 'text-slate-600'
                          }
                        >
                          {STATUS_LABELS[a.status] || a.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                        {formatShortDate(a.updatedAt)}
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectAssessment(a);
                            onNavigate('identitas');
                          }}
                          className="text-xs font-medium text-[#1E40AF] hover:underline whitespace-nowrap"
                        >
                          Buka
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
