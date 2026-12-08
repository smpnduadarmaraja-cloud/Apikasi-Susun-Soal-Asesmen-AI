import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  FilePlus,
  FileText,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { SUBJECT_OPTIONS } from '../constants';
import { uploadAndParseDocuments } from '../lib/api';
import {
  createSourceMaterial,
  deleteSourceMaterial,
  updateSourceMaterial,
} from '../lib/db';
import { formatFileSize, formatShortDate } from '../lib/helpers';
import {
  Assessment,
  NavSection,
  SourceMaterial,
  UserProfile,
} from '../types';

interface SourcesViewProps {
  profile: UserProfile;
  assessment: Assessment;
  sources: SourceMaterial[];
  readOnly: boolean;
  onSourcesChange: (next: SourceMaterial[]) => void;
  onToggleSourceId: (sourceId: string) => void;
  onSelectMultipleSourceIds: (sourceIds: string[]) => void;
  onNavigate: (section: NavSection) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const METHOD_LABELS: Record<SourceMaterial['extractionMethod'], string> = {
  docx: 'Word Parser',
  pdf: 'PDF Teks',
  xlsx: 'Excel Parser',
  pptx: 'PowerPoint Slide',
  txt: 'Teks Polos',
  ocr_gemini: 'OCR AI (Pindaian)',
  manual: 'Input Manual',
};

export function SourcesView({
  profile,
  assessment,
  sources,
  readOnly,
  onSourcesChange,
  onToggleSourceId,
  onSelectMultipleSourceIds,
  onNavigate,
  onNotify,
}: SourcesViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [forceOcr, setForceOcr] = useState(false);
  const [shareByDefault, setShareByDefault] = useState(true);

  // Filters & grouping
  const [search, setSearch] = useState('');
  const [filterSubject, setFilterSubject] = useState('ALL');
  const [filterGrade, setFilterGrade] = useState('ALL');
  const [filterSemester, setFilterSemester] = useState('ALL');
  const [filterYear, setFilterYear] = useState('ALL');

  // Preview / Edit modal
  const [viewingSource, setViewingSource] = useState<SourceMaterial | null>(null);
  const [editText, setEditText] = useState('');
  const [editName, setEditName] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Manual text input modal
  const [manualOpen, setManualOpen] = useState(false);
  const [manualTitle, setManualTitle] = useState('');
  const [manualBody, setManualBody] = useState('');
  const [savingManual, setSavingManual] = useState(false);

  const selectedSet = useMemo(() => new Set(assessment.sourceIds), [assessment.sourceIds]);

  const handleFilesUpload = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    if (files.length > 10) {
      onNotify('Maksimal 10 file dapat diunggah sekaligus.', 'error');
      return;
    }
    setUploading(true);
    try {
      const parsedList = await uploadAndParseDocuments(files, {
        forceOcr,
        model: assessment.aiModel,
      });

      const createdDocs: SourceMaterial[] = [];
      const newSelectedIds: string[] = [...assessment.sourceIds];
      let successCount = 0;
      let failCount = 0;

      for (const parsed of parsedList) {
        const saved = await createSourceMaterial({
          ownerId: profile.uid,
          ownerName: profile.displayName,
          fileName: parsed.fileName,
          fileSize: parsed.fileSize,
          fileType: parsed.fileType,
          mimeType: parsed.mimeType,
          extractionMethod: parsed.extractionMethod,
          status: parsed.status,
          errorMessage: parsed.errorMessage,
          extractedText: parsed.extractedText,
          charCount: parsed.charCount,
          pageOrSlideCount: parsed.pageOrSlideCount,
          subject: assessment.identity.subject || 'Umum',
          grade: assessment.identity.grade || 'VIII',
          semester: assessment.identity.semester || 'Ganjil',
          academicYear: assessment.identity.academicYear || '2026/2027',
          tags: [parsed.fileType],
          sharedWithSchool: shareByDefault,
        });
        createdDocs.push(saved);
        if (saved.status === 'success') {
          successCount++;
          if (!newSelectedIds.includes(saved.id) && newSelectedIds.length < 20) {
            newSelectedIds.push(saved.id);
          }
        } else {
          failCount++;
        }
      }

      onSourcesChange([...createdDocs, ...sources]);
      if (successCount > 0) {
        onSelectMultipleSourceIds(newSelectedIds);
      }

      if (failCount === 0) {
        onNotify(`${successCount} dokumen berhasil dibaca dan ditambahkan ke referensi aktif.`, 'success');
      } else if (successCount > 0) {
        onNotify(
          `${successCount} dokumen berhasil dibaca, ${failCount} dokumen gagal dibaca (periksa detail pesan kesalahan).`,
          'error'
        );
      } else {
        onNotify(
          `${failCount} dokumen gagal dibaca. Dokumen gagal tidak diikutsertakan dalam analisis AI.`,
          'error'
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunggah dokumen.', 'error');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleReplaceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = replacingId;
    setReplacingId(null);
    if (!file || !targetId) return;
    setUploading(true);
    try {
      const [parsed] = await uploadAndParseDocuments([file], {
        forceOcr,
        model: assessment.aiModel,
      });
      await updateSourceMaterial(targetId, {
        fileName: parsed.fileName,
        fileSize: parsed.fileSize,
        fileType: parsed.fileType,
        mimeType: parsed.mimeType,
        extractionMethod: parsed.extractionMethod,
        status: parsed.status,
        errorMessage: parsed.errorMessage,
        extractedText: parsed.extractedText,
        pageOrSlideCount: parsed.pageOrSlideCount,
      });
      onSourcesChange(
        sources.map((s) =>
          s.id === targetId
            ? {
                ...s,
                ...parsed,
              }
            : s
        )
      );
      if (parsed.status === 'success') {
        onNotify(`Dokumen berhasil diganti dengan "${parsed.fileName}".`, 'success');
      } else {
        onNotify(`Gagal membaca file pengganti: ${parsed.errorMessage}`, 'error');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengganti dokumen.', 'error');
    } finally {
      setUploading(false);
      if (replaceInputRef.current) replaceInputRef.current.value = '';
    }
  };

  const handleSaveManual = async () => {
    if (!manualTitle.trim() || manualBody.trim().length < 20) {
      onNotify('Isi judul dan teks materi/ATP minimal 20 karakter.', 'error');
      return;
    }
    setSavingManual(true);
    try {
      const saved = await createSourceMaterial({
        ownerId: profile.uid,
        ownerName: profile.displayName,
        fileName: manualTitle.trim().endsWith('.txt')
          ? manualTitle.trim()
          : `${manualTitle.trim()}.txt`,
        fileSize: new Blob([manualBody]).size,
        fileType: 'TEKS',
        mimeType: 'text/plain',
        extractionMethod: 'manual',
        status: 'success',
        errorMessage: '',
        extractedText: manualBody.trim(),
        charCount: manualBody.trim().length,
        pageOrSlideCount: Math.max(1, Math.ceil(manualBody.length / 2500)),
        subject: assessment.identity.subject || 'Umum',
        grade: assessment.identity.grade || 'VIII',
        semester: assessment.identity.semester || 'Ganjil',
        academicYear: assessment.identity.academicYear || '2026/2027',
        tags: ['ATP', 'Manual'],
        sharedWithSchool: shareByDefault,
      });
      onSourcesChange([saved, ...sources]);
      if (assessment.sourceIds.length < 20) {
        onSelectMultipleSourceIds([...assessment.sourceIds, saved.id]);
      }
      setManualOpen(false);
      setManualTitle('');
      setManualBody('');
      onNotify('Catatan ATP/materi berhasil disimpan dan dipilih sebagai referensi.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan materi manual.', 'error');
    } finally {
      setSavingManual(false);
    }
  };

  const handleDeleteSource = async (source: SourceMaterial) => {
    try {
      await deleteSourceMaterial(source.id);
      onSourcesChange(sources.filter((s) => s.id !== source.id));
      if (selectedSet.has(source.id)) {
        onSelectMultipleSourceIds(assessment.sourceIds.filter((id) => id !== source.id));
      }
      if (viewingSource?.id === source.id) setViewingSource(null);
      onNotify(`Dokumen "${source.fileName}" telah dihapus.`, 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus dokumen.', 'error');
    }
  };

  const handleSaveEditedText = async () => {
    if (!viewingSource) return;
    setSavingEdit(true);
    try {
      await updateSourceMaterial(viewingSource.id, {
        fileName: editName.trim() || viewingSource.fileName,
        extractedText: editText,
        status: editText.trim().length >= 10 ? 'success' : 'error',
        errorMessage: editText.trim().length >= 10 ? '' : 'Teks materi kosong.',
      });
      onSourcesChange(
        sources.map((s) =>
          s.id === viewingSource.id
            ? {
                ...s,
                fileName: editName.trim() || s.fileName,
                extractedText: editText,
                charCount: editText.length,
                status: editText.trim().length >= 10 ? 'success' : 'error',
              }
            : s
        )
      );
      setViewingSource(null);
      onNotify('Perubahan isi sumber materi berhasil disimpan.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan perubahan.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const uniqueYears = useMemo(
    () => Array.from(new Set(sources.map((s) => s.academicYear).filter(Boolean))).sort().reverse(),
    [sources]
  );

  const uniqueSubjects = useMemo(
    () => Array.from(new Set([...SUBJECT_OPTIONS, ...sources.map((s) => s.subject).filter(Boolean)])),
    [sources]
  );

  const filteredSources = useMemo(() => {
    const q = search.toLowerCase().trim();
    return sources.filter((s) => {
      if (filterSubject !== 'ALL' && s.subject !== filterSubject) return false;
      if (filterGrade !== 'ALL' && s.grade !== filterGrade) return false;
      if (filterSemester !== 'ALL' && s.semester !== filterSemester) return false;
      if (filterYear !== 'ALL' && s.academicYear !== filterYear) return false;
      if (
        q &&
        !s.fileName.toLowerCase().includes(q) &&
        !s.subject.toLowerCase().includes(q) &&
        !s.ownerName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [sources, search, filterSubject, filterGrade, filterSemester, filterYear]);

  const activeValidCount = sources.filter(
    (s) => selectedSet.has(s.id) && s.status === 'success'
  ).length;
  const activeTotalChars = sources
    .filter((s) => selectedSet.has(s.id) && s.status === 'success')
    .reduce((acc, s) => acc + (s.charCount || 0), 0);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">Langkah 3 · Import & Pustaka Referensi</p>
          <h1 className="font-display text-2xl font-semibold text-[#0B1F3A] mt-0.5">
            Sumber Materi Pembelajaran
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Unggah beberapa dokumen ATP, tujuan pembelajaran, modul ajar, atau pindaian sekaligus
            sebagai basis referensi utama AI.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {!readOnly && (
            <button
              type="button"
              onClick={() => setManualOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#0B1F3A] bg-white border border-[#DCE3EC] rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <FilePlus className="w-4 h-4" />
              Tempel Teks ATP
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('analisis')}
            disabled={activeValidCount === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1E40AF] rounded-lg hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            Analisis AI ({activeValidCount})
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Drag & Drop Multi-File Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!readOnly && e.dataTransfer.files?.length) {
            void handleFilesUpload(e.dataTransfer.files);
          }
        }}
        className={`bg-white border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
          dragging
            ? 'border-[#1E40AF] bg-[#EFF4FF]'
            : 'border-[#CBD5E1] hover:border-[#94A3B8]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".docx,.pdf,.xlsx,.pptx,.txt,.png,.jpg,.jpeg,.webp"
          onChange={(e) => {
            if (e.target.files?.length) void handleFilesUpload(e.target.files);
          }}
          className="hidden"
        />
        <input
          ref={replaceInputRef}
          type="file"
          accept=".docx,.pdf,.xlsx,.pptx,.txt,.png,.jpg,.jpeg,.webp"
          onChange={handleReplaceFile}
          className="hidden"
        />

        <Upload className="w-8 h-8 text-[#1E40AF] mx-auto mb-3" />
        <p className="font-display text-base font-semibold text-[#0B1F3A]">
          {uploading
            ? 'Sedang membaca dan mengekstrak isi dokumen...'
            : 'Seret & letakkan file di sini, atau klik untuk memilih'}
        </p>
        <p className="text-xs text-slate-500 mt-1">
          Mendukung Word (.docx) · PDF (.pdf) · Excel (.xlsx) · PowerPoint (.pptx) · Teks (.txt) ·
          Gambar/Scan (.png, .jpg, .webp) dengan OCR otomatis · Maks. 15 MB/file
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-4">
          <button
            type="button"
            disabled={uploading || readOnly}
            onClick={() => fileInputRef.current?.click()}
            className="px-5 py-2.5 text-sm font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132D52] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {uploading ? 'Memproses...' : 'Pilih Dokumen (Bisa Banyak)'}
          </button>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={forceOcr}
              onChange={(e) => setForceOcr(e.target.checked)}
              className="rounded border-slate-300 text-[#1E40AF] focus:ring-[#1E40AF]"
            />
            Paksa mode OCR AI untuk PDF bergambar/pindaian
          </label>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={shareByDefault}
              onChange={(e) => setShareByDefault(e.target.checked)}
              className="rounded border-slate-300 text-[#1E40AF] focus:ring-[#1E40AF]"
            />
            Bagikan ke pustaka guru sekolah
          </label>
        </div>
      </div>

      {/* Reference Base Summary & Filters */}
      <div className="bg-white border border-[#DCE3EC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#DCE3EC] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
            <span className="font-semibold text-[#0B1F3A] text-sm">
              Basis Referensi Aktif: <span className="font-mono tabular-nums">{activeValidCount}</span> dokumen
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {activeTotalChars.toLocaleString('id-ID')} karakter teks
            </span>
            <span aria-hidden="true">·</span>
            <span>Digabung otomatis saat analisis & pembuatan soal</span>
          </div>

          <div className="flex items-center gap-3 text-xs shrink-0">
            <button
              type="button"
              onClick={() => {
                const matching = filteredSources
                  .filter((s) => s.status === 'success')
                  .map((s) => s.id)
                  .slice(0, 20);
                onSelectMultipleSourceIds(matching);
              }}
              className="text-[#1E40AF] font-medium hover:underline whitespace-nowrap"
            >
              Pilih semua tampil
            </button>
            <span className="text-slate-300">/</span>
            <button
              type="button"
              onClick={() => onSelectMultipleSourceIds([])}
              className="text-slate-500 hover:text-slate-800 whitespace-nowrap"
            >
              Kosongkan pilihan
            </button>
          </div>
        </div>

        {/* Filter bar */}
        <div className="px-6 py-3 bg-[#F7F9FC] border-b border-[#DCE3EC] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama file / guru..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white rounded-md border border-[#DCE3EC] focus:outline-none focus:border-[#1E40AF]"
            />
          </div>
          <select
            value={filterSubject}
            onChange={(e) => setFilterSubject(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white rounded-md border border-[#DCE3EC]"
          >
            <option value="ALL">Semua Mata Pelajaran</option>
            {uniqueSubjects.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            value={filterGrade}
            onChange={(e) => setFilterGrade(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white rounded-md border border-[#DCE3EC]"
          >
            <option value="ALL">Semua Kelas</option>
            <option value="VII">Kelas VII</option>
            <option value="VIII">Kelas VIII</option>
            <option value="IX">Kelas IX</option>
          </select>
          <select
            value={filterSemester}
            onChange={(e) => setFilterSemester(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white rounded-md border border-[#DCE3EC]"
          >
            <option value="ALL">Semua Semester</option>
            <option value="Ganjil">Ganjil</option>
            <option value="Genap">Genap</option>
          </select>
          <select
            value={filterYear}
            onChange={(e) => setFilterYear(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white rounded-md border border-[#DCE3EC]"
          >
            <option value="ALL">Semua Tahun Ajaran</option>
            {uniqueYears.map((y) => (
              <option key={y} value={y}>
                TA {y}
              </option>
            ))}
          </select>
        </div>

        {/* File Table */}
        {filteredSources.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <FileText className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-700">
              Belum ada sumber materi yang cocok dengan filter
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Unggah file Word, PDF, Excel, PowerPoint, teks, atau gambar hasil pindaian di atas.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DCE3EC] text-xs font-medium text-slate-500">
                  <th className="py-3 pl-6 pr-2 w-10">Gunakan</th>
                  <th className="py-3 px-4">Nama Dokumen & Pengelompokan</th>
                  <th className="py-3 px-4">Jenis / Metode</th>
                  <th className="py-3 px-4 text-right">Ukuran</th>
                  <th className="py-3 px-4">Status Pembacaan</th>
                  <th className="py-3 px-6 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredSources.map((s) => {
                  const isSelected = selectedSet.has(s.id);
                  const canEdit =
                    !readOnly &&
                    (s.ownerId === profile.uid || profile.role === 'wakasek_kurikulum');
                  return (
                    <tr
                      key={s.id}
                      className={`hover:bg-[#F7F9FC] transition-colors ${
                        isSelected ? 'bg-[#EFF4FF]/50' : ''
                      }`}
                    >
                      <td className="py-3.5 pl-6 pr-2 align-top">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          disabled={s.status !== 'success' || readOnly}
                          onChange={() => onToggleSourceId(s.id)}
                          aria-label={`Pilih ${s.fileName}`}
                          className="mt-0.5 rounded border-slate-300 text-[#1E40AF] focus:ring-[#1E40AF] disabled:opacity-40"
                        />
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <p className="font-medium text-slate-900 text-sm break-all">{s.fileName}</p>
                        <p className="text-slate-500 mt-0.5">
                          {s.subject || 'Umum'} · Kelas {s.grade} / {s.semester} · TA{' '}
                          {s.academicYear} · {formatShortDate(s.createdAt)}
                        </p>
                        {s.status === 'error' && s.errorMessage && (
                          <p className="text-red-700 mt-1 leading-relaxed">{s.errorMessage}</p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-top whitespace-nowrap text-slate-600">
                        <p className="font-mono font-medium text-slate-800">{s.fileType}</p>
                        <p className="text-[11px] text-slate-500">
                          {METHOD_LABELS[s.extractionMethod] || s.extractionMethod}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 align-top text-right whitespace-nowrap font-mono tabular-nums text-slate-600">
                        <p>{formatFileSize(s.fileSize)}</p>
                        {s.status === 'success' && (
                          <p className="text-[11px] text-slate-400">
                            {s.charCount.toLocaleString('id-ID')} kar.
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        {s.status === 'success' ? (
                          <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Terbaca ({s.pageOrSlideCount || 1} hal/slide)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-red-700 font-medium">
                            <AlertCircle className="w-3.5 h-3.5" />
                            Gagal dibaca
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-6 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setViewingSource(s);
                              setEditName(s.fileName);
                              setEditText(s.extractedText);
                            }}
                            title="Lihat / edit isi terekstrak"
                            className="p-1.5 text-slate-500 hover:text-[#1E40AF] rounded-md"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setReplacingId(s.id);
                                  replaceInputRef.current?.click();
                                }}
                                title="Ganti dokumen"
                                className="p-1.5 text-slate-500 hover:text-[#0B1F3A] rounded-md"
                              >
                                <RefreshCw className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteSource(s)}
                                title="Hapus dokumen"
                                className="p-1.5 text-slate-500 hover:text-red-600 rounded-md"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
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

      {/* Modal: View / Edit Extracted Text */}
      {viewingSource && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#DCE3EC] rounded-xl w-full max-w-4xl max-h-[88vh] flex flex-col">
            <div className="px-6 py-4 border-b border-[#DCE3EC] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="font-display text-base font-semibold text-[#0B1F3A] truncate">
                  Isi Terekstrak — {viewingSource.fileName}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {METHOD_LABELS[viewingSource.extractionMethod]} ·{' '}
                  {editText.length.toLocaleString('id-ID')} karakter
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingSource(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 overflow-y-auto flex-1">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Dokumen
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DCE3EC]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Teks Sumber Referensi (dapat disunting apabila hasil OCR perlu dirapikan)
                </label>
                <textarea
                  rows={16}
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  className="w-full px-3.5 py-3 text-xs font-mono leading-relaxed rounded-lg border border-[#DCE3EC] focus:outline-none focus:border-[#1E40AF]"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-[#DCE3EC] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setViewingSource(null)}
                className="px-4 py-2 text-sm text-slate-600 hover:text-slate-900"
              >
                Tutup
              </button>
              {!readOnly &&
                (viewingSource.ownerId === profile.uid ||
                  profile.role === 'wakasek_kurikulum') && (
                  <button
                    type="button"
                    disabled={savingEdit}
                    onClick={() => void handleSaveEditedText()}
                    className="px-4 py-2 text-sm font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132D52] disabled:opacity-50"
                  >
                    {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </button>
                )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Manual ATP / Material Paste */}
      {manualOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#DCE3EC] rounded-xl w-full max-w-3xl max-h-[88vh] flex flex-col">
            <div className="px-6 py-4 border-b border-[#DCE3EC] flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[#0B1F3A]">
                Tambah Teks ATP / Ringkasan Materi Manual
              </h3>
              <button
                type="button"
                onClick={() => setManualOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 overflow-y-auto flex-1">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Judul Dokumen / Bab
                </label>
                <input
                  type="text"
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder="Contoh: ATP IPA Kelas VIII Semester Ganjil - Sistem Pencernaan"
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DCE3EC]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Isi ATP, Tujuan Pembelajaran, dan Uraian Materi
                </label>
                <textarea
                  rows={14}
                  value={manualBody}
                  onChange={(e) => setManualBody(e.target.value)}
                  placeholder="Tempelkan teks ATP, TP, definisi, fakta, rumus, atau ringkasan materi pembelajaran di sini..."
                  className="w-full px-3.5 py-3 text-sm leading-relaxed rounded-lg border border-[#DCE3EC] focus:outline-none focus:border-[#1E40AF]"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-[#DCE3EC] flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setManualOpen(false)}
                className="px-4 py-2 text-sm text-slate-600"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingManual}
                onClick={() => void handleSaveManual()}
                className="px-4 py-2 text-sm font-medium text-white bg-[#1E40AF] rounded-lg hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                {savingManual ? 'Menyimpan...' : 'Simpan ke Pustaka'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
