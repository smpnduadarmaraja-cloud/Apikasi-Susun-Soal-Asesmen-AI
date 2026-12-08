import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  FilePlus2,
  FolderOpen,
  Lock,
  Search,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { ASSESSMENT_TYPE_PRESETS, SUBJECT_OPTIONS } from '../constants';
import { formatShortDate, getTimestampMs } from '../lib/helpers';
import { Assessment, NavSection, UserProfile } from '../types';

interface ArchiveViewProps {
  profile: UserProfile;
  assessments: Assessment[];
  activeAssessmentId: string | null;
  onCreateNew: () => void;
  onOpenAssessment: (assessment: Assessment, target?: NavSection) => void;
  onDuplicateAssessment: (source: Assessment, newAcademicYear: string, suffix: string) => Promise<void>;
  onDeleteAssessment: (assessment: Assessment) => Promise<void>;
  onChangeStatus: (assessment: Assessment, nextStatus: Assessment['status']) => Promise<void>;
}

const STATUS_LABELS: Record<Assessment['status'], string> = {
  draft: 'Draf',
  generated: 'Soal Tersusun',
  validated: 'Tervalidasi',
  final: 'Final / Siap Cetak',
  locked: 'Terkunci Arsip',
};

export function ArchiveView({
  profile,
  assessments,
  activeAssessmentId,
  onCreateNew,
  onOpenAssessment,
  onDuplicateAssessment,
  onDeleteAssessment,
  onChangeStatus,
}: ArchiveViewProps) {
  const [search, setSearch] = useState('');
  const [filterYear, setFilterYear] = useState('ALL');
  const [filterSem, setFilterSem] = useState('ALL');
  const [filterSubject, setFilterSubject] = useState('ALL');
  const [filterGrade, setFilterGrade] = useState('ALL');
  const [filterType, setFilterType] = useState('ALL');

  const [dupTarget, setDupTarget] = useState<Assessment | null>(null);
  const [dupYear, setDupYear] = useState('2027/2028');
  const [dupSuffix, setDupSuffix] = useState('(Salinan)');
  const [dupBusy, setDupBusy] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<Assessment | null>(null);
  const [delBusy, setDelBusy] = useState(false);

  const isAdmin = profile.role === 'wakasek_kurikulum';

  const years = useMemo(
    () =>
      Array.from(new Set(assessments.map((a) => a.identity.academicYear).filter(Boolean)))
        .sort()
        .reverse(),
    [assessments]
  );

  const subjects = useMemo(
    () =>
      Array.from(new Set([...SUBJECT_OPTIONS, ...assessments.map((a) => a.identity.subject).filter(Boolean)])),
    [assessments]
  );

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return [...assessments]
      .sort((a, b) => getTimestampMs(b.updatedAt) - getTimestampMs(a.updatedAt))
      .filter((a) => {
        if (filterYear !== 'ALL' && a.identity.academicYear !== filterYear) return false;
        if (filterSem !== 'ALL' && a.identity.semester !== filterSem) return false;
        if (filterSubject !== 'ALL' && a.identity.subject !== filterSubject) return false;
        if (filterGrade !== 'ALL' && a.identity.grade !== filterGrade) return false;
        if (filterType !== 'ALL' && a.identity.assessmentTypePreset !== filterType) return false;
        if (
          q &&
          !a.identity.subject.toLowerCase().includes(q) &&
          !a.identity.fullDocumentTitle.toLowerCase().includes(q) &&
          !(a.identity.authorName || '').toLowerCase().includes(q) &&
          !(a.ownerName || '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
  }, [assessments, search, filterYear, filterSem, filterSubject, filterGrade, filterType]);

  const computeNextYear = (curr: string) => {
    const match = curr.match(/^(\d{4})\/(\d{4})$/);
    if (match) return `${Number(match[1]) + 1}/${Number(match[2]) + 1}`;
    return '2027/2028';
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">Langkah 1 & 13 · Repositori Perangkat Sekolah</p>
          <h1 className="font-display text-2xl font-semibold text-[#0B1F3A] mt-0.5">
            Arsip & Manajemen Asesmen
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Kelola seluruh perangkat asesmen berdasarkan tahun ajaran, semester, mata pelajaran,
            kelas, jenis asesmen, dan guru penyusun.
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateNew}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1E40AF] rounded-lg hover:bg-[#1D4ED8] whitespace-nowrap shrink-0"
        >
          <FilePlus2 className="w-4 h-4" />
          Buat Asesmen Baru
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#DCE3EC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 bg-[#F7F9FC] border-b border-[#DCE3EC] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari guru / mapel / judul..."
              className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-[#DCE3EC] rounded-md"
            />
          </div>
          <select
            value={filterYear}
            onChange={(e) => setFilterYear(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-[#DCE3EC] rounded-md"
          >
            <option value="ALL">Semua Tahun Ajaran</option>
            {years.map((y) => (
              <option key={y} value={y}>
                TA {y}
              </option>
            ))}
          </select>
          <select
            value={filterSem}
            onChange={(e) => setFilterSem(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-[#DCE3EC] rounded-md"
          >
            <option value="ALL">Semua Semester</option>
            <option value="Ganjil">Ganjil</option>
            <option value="Genap">Genap</option>
          </select>
          <select
            value={filterSubject}
            onChange={(e) => setFilterSubject(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-[#DCE3EC] rounded-md"
          >
            <option value="ALL">Semua Mapel</option>
            {subjects.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            value={filterGrade}
            onChange={(e) => setFilterGrade(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-[#DCE3EC] rounded-md"
          >
            <option value="ALL">Semua Kelas</option>
            <option value="VII">Kelas VII</option>
            <option value="VIII">Kelas VIII</option>
            <option value="IX">Kelas IX</option>
          </select>
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-[#DCE3EC] rounded-md"
          >
            <option value="ALL">Semua Jenis</option>
            {ASSESSMENT_TYPE_PRESETS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        {filtered.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <FolderOpen className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-700">
              Tidak ditemukan asesmen sesuai filter
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Ubah kata kunci pencarian atau buat perangkat asesmen baru.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DCE3EC] text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Perangkat Asesmen</th>
                  <th className="py-3 px-4">Kelas / Sem / TA</th>
                  <th className="py-3 px-4">Guru Penyusun</th>
                  <th className="py-3 px-4 text-right">Soal / Bobot</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Diperbarui</th>
                  <th className="py-3 px-6 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((a) => {
                  const isActive = a.id === activeAssessmentId;
                  const canModify =
                    isAdmin || (a.ownerId === profile.uid && a.status !== 'locked');
                  return (
                    <tr
                      key={a.id}
                      className={`hover:bg-[#F7F9FC] transition-colors ${
                        isActive ? 'bg-[#EFF4FF]/60' : ''
                      }`}
                    >
                      <td className="py-3.5 px-6">
                        <p className="text-sm font-medium text-[#0B1F3A]">
                          {a.identity.subject}
                          {isActive && (
                            <span className="ml-2 text-xs font-normal text-[#1E40AF]">(Aktif)</span>
                          )}
                        </p>
                        <p className="text-slate-500 truncate max-w-xs mt-0.5">
                          {a.identity.fullDocumentTitle}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-slate-700">
                        Kls {a.identity.grade} · {a.identity.semester} ·{' '}
                        <span className="font-mono tabular-nums">{a.identity.academicYear}</span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-slate-600">
                        {a.identity.authorName || a.ownerName || '-'}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap font-mono tabular-nums text-slate-800">
                        {a.questionCount || 0} / {a.totalWeight || 0}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={
                            a.status === 'final' || a.status === 'validated'
                              ? 'text-emerald-700 font-medium'
                              : a.status === 'locked'
                              ? 'text-amber-700 font-medium'
                              : 'text-slate-600'
                          }
                        >
                          {STATUS_LABELS[a.status]}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-slate-500 tabular-nums">
                        {formatShortDate(a.updatedAt)}
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenAssessment(a, 'identitas')}
                            className="text-xs font-medium text-[#1E40AF] hover:underline"
                          >
                            Buka
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenAssessment(a, 'ekspor')}
                            className="text-xs text-slate-600 hover:text-slate-900"
                          >
                            Ekspor
                          </button>
                          <button
                            type="button"
                            title="Duplikasi untuk tahun ajaran berikutnya"
                            onClick={() => {
                              setDupTarget(a);
                              setDupYear(computeNextYear(a.identity.academicYear));
                              setDupSuffix('');
                            }}
                            className="p-1 text-slate-500 hover:text-[#0B1F3A]"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          {canModify && a.status !== 'final' && a.status !== 'locked' && (
                            <button
                              type="button"
                              title="Tandai Final / Siap Cetak"
                              onClick={() => void onChangeStatus(a, 'final')}
                              className="p-1 text-slate-500 hover:text-emerald-700"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              title={a.status === 'locked' ? 'Buka Kunci Arsip' : 'Kunci Arsip Resmi'}
                              onClick={() =>
                                void onChangeStatus(a, a.status === 'locked' ? 'final' : 'locked')
                              }
                              className="p-1 text-slate-500 hover:text-amber-700"
                            >
                              {a.status === 'locked' ? (
                                <Unlock className="w-3.5 h-3.5" />
                              ) : (
                                <Lock className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                          {canModify && (
                            <button
                              type="button"
                              title="Hapus asesmen"
                              onClick={() => setConfirmDelete(a)}
                              className="p-1 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Duplicate Assessment Modal (reuse for next academic year) */}
      {dupTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#DCE3EC] rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[#0B1F3A]">
                Duplikasi Asesmen untuk Tahun Berikutnya
              </h3>
              <button
                type="button"
                onClick={() => setDupTarget(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Seluruh identitas, rujukan sumber materi, analisis, komposisi, dan{' '}
              <strong>{dupTarget.questionCount || 0} butir soal</strong> akan disalin sebagai proyek
              baru yang bebas Anda ubah kembali.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tahun Ajaran Baru
              </label>
              <input
                type="text"
                value={dupYear}
                onChange={(e) => setDupYear(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-[#DCE3EC] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tambahan Label Judul (opsional)
              </label>
              <input
                type="text"
                value={dupSuffix}
                onChange={(e) => setDupSuffix(e.target.value)}
                placeholder="Misal: PAKET B atau kosongkan"
                className="w-full px-3 py-2 text-sm border border-[#DCE3EC] rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDupTarget(null)}
                className="px-4 py-2 text-xs text-slate-600"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={dupBusy || !dupYear.trim()}
                onClick={async () => {
                  setDupBusy(true);
                  try {
                    await onDuplicateAssessment(dupTarget, dupYear.trim(), dupSuffix.trim());
                    setDupTarget(null);
                  } finally {
                    setDupBusy(false);
                  }
                }}
                className="px-4 py-2 text-xs font-medium text-white bg-[#1E40AF] rounded-lg hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                {dupBusy ? 'Menyalin...' : 'Buat Salinan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#DCE3EC] rounded-xl w-full max-w-md p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-red-700">
              Hapus Asesmen dari Arsip?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Perangkat <strong>{confirmDelete.identity.subject}</strong> ({confirmDelete.identity.fullDocumentTitle} · TA {confirmDelete.identity.academicYear}) beserta seluruh butir soalnya akan dihapus permanen. Dokumen sumber materi di pustaka tidak ikut terhapus.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 text-xs text-slate-600"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={delBusy}
                onClick={async () => {
                  setDelBusy(true);
                  try {
                    await onDeleteAssessment(confirmDelete);
                    setConfirmDelete(null);
                  } finally {
                    setDelBusy(false);
                  }
                }}
                className="px-4 py-2 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
              >
                {delBusy ? 'Menghapus...' : 'Hapus Permanen'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
