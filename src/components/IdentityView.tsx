import { ArrowRight, Plus, Save, Trash2 } from 'lucide-react';
import {
  ASSESSMENT_TYPE_PRESETS,
  QUESTION_TYPE_META,
  QUESTION_TYPE_ORDER,
  SCHOOL_OFFICIAL,
  SUBJECT_OPTIONS,
} from '../constants';
import { Assessment, AssessmentIdentity, NavSection, SchoolSettings } from '../types';
import { KopSurat } from './KopSurat';

interface IdentityViewProps {
  assessment: Assessment;
  settings: SchoolSettings;
  readOnly: boolean;
  onChangeIdentity: (next: AssessmentIdentity) => void;
  onSaveNow: () => void;
  onNavigate: (section: NavSection) => void;
}

export function IdentityView({
  assessment,
  settings,
  readOnly,
  onChangeIdentity,
  onSaveNow,
  onNavigate,
}: IdentityViewProps) {
  const id = assessment.identity;

  const update = (patch: Partial<AssessmentIdentity>) => {
    const next = { ...id, ...patch };
    if (patch.assessmentTypePreset !== undefined || patch.customAssessmentTitle !== undefined) {
      const preset = ASSESSMENT_TYPE_PRESETS.find((p) => p.value === next.assessmentTypePreset);
      if (next.assessmentTypePreset === 'LAINNYA') {
        next.fullDocumentTitle =
          next.customAssessmentTitle.trim() || 'ASESMEN SUMATIF';
      } else if (preset) {
        next.fullDocumentTitle = preset.heading;
      }
    }
    onChangeIdentity(next);
  };

  const updateInstruction = (idx: number, val: string) => {
    const list = [...id.generalInstructions];
    list[idx] = val;
    update({ generalInstructions: list });
  };

  const addInstruction = () => {
    update({ generalInstructions: [...id.generalInstructions, ''] });
  };

  const removeInstruction = (idx: number) => {
    update({ generalInstructions: id.generalInstructions.filter((_, i) => i !== idx) });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">Langkah 2 · Identitas & Kop Resmi</p>
          <h1 className="font-display text-2xl font-semibold text-[#0B1F3A] mt-0.5">
            Identitas Asesmen
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Seluruh kolom di bawah otomatis terhubung ke naskah soal, kisi-kisi, kunci jawaban,
            kartu soal, dan ekspor dokumen.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {!readOnly && (
            <button
              type="button"
              onClick={onSaveNow}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#0B1F3A] bg-white border border-[#DCE3EC] rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Save className="w-4 h-4" />
              Simpan
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('sumber')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1E40AF] rounded-lg hover:bg-[#1D4ED8] whitespace-nowrap shrink-0"
          >
            Lanjut: Sumber Materi
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Live preview of official school Kop */}
      <div className="bg-white border border-[#DCE3EC] rounded-xl p-6 overflow-x-auto">
        <p className="text-xs font-medium text-slate-500 mb-4">
          Pratinjau Kop Dokumen Resmi
        </p>
        <div className="exam-paper max-w-3xl mx-auto">
          <KopSurat
            settings={settings}
            documentTitle={id.fullDocumentTitle}
            includeLogo={assessment.exportPrefs.includeLogo}
            compact
          />
        </div>
      </div>

      {/* 12 Official Identity Fields */}
      <div className="bg-white border border-[#DCE3EC] rounded-xl p-6 space-y-6">
        <h2 className="font-display text-base font-semibold text-[#0B1F3A] pb-3 border-b border-[#DCE3EC]">
          Data Utama Perangkat Asesmen
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              1. Satuan Pendidikan (Otomatis)
            </label>
            <input
              type="text"
              value={settings.schoolName || SCHOOL_OFFICIAL.schoolName}
              disabled
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE3EC] bg-slate-50 text-slate-700 font-medium"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              2. Mata Pelajaran (pilih atau ketik)
            </label>
            <input
              type="text"
              list="subject-options-list"
              value={id.subject}
              disabled={readOnly}
              onChange={(e) => update({ subject: e.target.value })}
              placeholder="Contoh: Ilmu Pengetahuan Alam (IPA)"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE3EC] focus:outline-none focus:ring-2 focus:ring-[#1E40AF]/20 focus:border-[#1E40AF] disabled:bg-slate-50"
            />
            <datalist id="subject-options-list">
              {SUBJECT_OPTIONS.map((subj) => (
                <option key={subj} value={subj} />
              ))}
            </datalist>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                3. Kelas
              </label>
              <select
                value={id.grade}
                disabled={readOnly}
                onChange={(e) => update({ grade: e.target.value as 'VII' | 'VIII' | 'IX' })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE3EC] bg-white focus:outline-none focus:ring-2 focus:ring-[#1E40AF]/20 focus:border-[#1E40AF] disabled:bg-slate-50"
              >
                <option value="VII">VII</option>
                <option value="VIII">VIII</option>
                <option value="IX">IX</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                4. Semester
              </label>
              <select
                value={id.semester}
                disabled={readOnly}
                onChange={(e) => update({ semester: e.target.value as 'Ganjil' | 'Genap' })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE3EC] bg-white focus:outline-none focus:ring-2 focus:ring-[#1E40AF]/20 focus:border-[#1E40AF] disabled:bg-slate-50"
              >
                <option value="Ganjil">Ganjil</option>
                <option value="Genap">Genap</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              5. Tahun Ajaran
            </label>
            <input
              type="text"
              value={id.academicYear}
              disabled={readOnly}
              onChange={(e) => update({ academicYear: e.target.value })}
              placeholder="2026/2027"
              className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg border border-[#DCE3EC] focus:outline-none focus:ring-2 focus:ring-[#1E40AF]/20 focus:border-[#1E40AF] disabled:bg-slate-50"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              6. Jenis Asesmen (Judul Kop)
            </label>
            <select
              value={id.assessmentTypePreset}
              disabled={readOnly}
              onChange={(e) => update({ assessmentTypePreset: e.target.value })}
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE3EC] bg-white focus:outline-none focus:ring-2 focus:ring-[#1E40AF]/20 focus:border-[#1E40AF] disabled:bg-slate-50"
            >
              {ASSESSMENT_TYPE_PRESETS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          {id.assessmentTypePreset === 'LAINNYA' && (
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Judul Asesmen Kustom (tampil di Kop Dokumen)
              </label>
              <input
                type="text"
                value={id.customAssessmentTitle}
                disabled={readOnly}
                onChange={(e) => update({ customAssessmentTitle: e.target.value })}
                placeholder="Contoh: ASESMEN SUMATIF LINGKUP MATERI BAB 3"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE3EC] focus:outline-none focus:ring-2 focus:ring-[#1E40AF]/20 focus:border-[#1E40AF]"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              7. Kurikulum
            </label>
            <input
              type="text"
              value={id.curriculum}
              disabled={readOnly}
              onChange={(e) => update({ curriculum: e.target.value })}
              placeholder="Kurikulum Merdeka"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE3EC] focus:outline-none focus:ring-2 focus:ring-[#1E40AF]/20 focus:border-[#1E40AF] disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              8. Alokasi Waktu
            </label>
            <input
              type="text"
              value={id.timeAllocation}
              disabled={readOnly}
              onChange={(e) => update({ timeAllocation: e.target.value })}
              placeholder="90 Menit"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE3EC] focus:outline-none focus:ring-2 focus:ring-[#1E40AF]/20 focus:border-[#1E40AF] disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              9. Target Jumlah Soal
            </label>
            <input
              type="number"
              min={1}
              max={100}
              value={id.targetQuestionCount}
              disabled={readOnly}
              onChange={(e) => update({ targetQuestionCount: Math.max(1, Number(e.target.value) || 1) })}
              className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg border border-[#DCE3EC] focus:outline-none focus:ring-2 focus:ring-[#1E40AF]/20 focus:border-[#1E40AF] disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              10. Nama Penyusun / Guru Mata Pelajaran
            </label>
            <input
              type="text"
              value={id.authorName}
              disabled={readOnly}
              onChange={(e) => update({ authorName: e.target.value })}
              placeholder="Nama lengkap beserta gelar"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE3EC] focus:outline-none focus:ring-2 focus:ring-[#1E40AF]/20 focus:border-[#1E40AF] disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              NIP Penyusun (opsional)
            </label>
            <input
              type="text"
              value={id.authorNip}
              disabled={readOnly}
              onChange={(e) => update({ authorNip: e.target.value })}
              placeholder="198501012010011001"
              className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg border border-[#DCE3EC] focus:outline-none focus:ring-2 focus:ring-[#1E40AF]/20 focus:border-[#1E40AF] disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              11. Tanggal Pelaksanaan
            </label>
            <input
              type="date"
              value={id.examDate}
              disabled={readOnly}
              onChange={(e) => update({ examDate: e.target.value })}
              className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg border border-[#DCE3EC] focus:outline-none focus:ring-2 focus:ring-[#1E40AF]/20 focus:border-[#1E40AF] disabled:bg-slate-50"
            />
          </div>
        </div>

        {/* Editable final title override */}
        <div className="pt-4 border-t border-slate-100">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Judul Resmi pada Naskah & Ekspor (dapat disesuaikan langsung)
          </label>
          <input
            type="text"
            value={id.fullDocumentTitle}
            disabled={readOnly}
            onChange={(e) => update({ fullDocumentTitle: e.target.value })}
            className="w-full px-3.5 py-2 text-sm font-medium rounded-lg border border-[#DCE3EC] focus:outline-none focus:ring-2 focus:ring-[#1E40AF]/20 focus:border-[#1E40AF] disabled:bg-slate-50"
          />
        </div>
      </div>

      {/* 12. General & Per-Section Instructions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#DCE3EC] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#DCE3EC]">
            <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
              12. Petunjuk Pengerjaan Umum
            </h2>
            {!readOnly && (
              <button
                type="button"
                onClick={addInstruction}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1E40AF] hover:underline whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah poin
              </button>
            )}
          </div>
          <div className="space-y-2.5">
            {id.generalInstructions.map((line, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <span className="font-mono text-xs text-slate-400 w-5 text-right shrink-0 tabular-nums">
                  {idx + 1}.
                </span>
                <input
                  type="text"
                  value={line}
                  disabled={readOnly}
                  onChange={(e) => updateInstruction(idx, e.target.value)}
                  className="flex-1 px-3 py-1.5 text-sm rounded-lg border border-[#DCE3EC] focus:outline-none focus:border-[#1E40AF] disabled:bg-slate-50"
                />
                {!readOnly && id.generalInstructions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeInstruction(idx)}
                    aria-label="Hapus petunjuk"
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-[#DCE3EC] rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-[#0B1F3A] pb-3 border-b border-[#DCE3EC]">
            Petunjuk per Bentuk Soal (Bagian I–VI)
          </h2>
          <div className="space-y-3">
            {QUESTION_TYPE_ORDER.map((type) => (
              <div key={type}>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {QUESTION_TYPE_META[type].roman}. {QUESTION_TYPE_META[type].label}
                </label>
                <input
                  type="text"
                  value={id.sectionInstructions?.[type] ?? QUESTION_TYPE_META[type].defaultInstruction}
                  disabled={readOnly}
                  onChange={(e) =>
                    update({
                      sectionInstructions: {
                        ...id.sectionInstructions,
                        [type]: e.target.value,
                      },
                    })
                  }
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#DCE3EC] focus:outline-none focus:border-[#1E40AF] disabled:bg-slate-50"
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
