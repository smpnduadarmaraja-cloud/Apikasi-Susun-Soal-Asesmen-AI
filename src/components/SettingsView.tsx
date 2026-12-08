import React, { useEffect, useRef, useState } from 'react';
import {
  DatabaseBackup,
  Download,
  Save,
  Shield,
  Upload,
} from 'lucide-react';
import {
  ALLOWED_AI_MODELS,
  BOOTSTRAPPED_ADMIN_EMAIL,
  ROLE_LABELS,
  SUBJECT_OPTIONS,
} from '../constants';
import {
  batchCreateQuestions,
  createAssessment,
  createSourceMaterial,
  listAllUsers,
  listQuestions,
  saveSchoolSettings,
  updateOwnProfile,
  updateUserRoleByAdmin,
} from '../lib/db';
import { downloadBlob } from '../lib/helpers';
import {
  AllowedModelId,
  Assessment,
  BackupPayload,
  SchoolSettings,
  SourceMaterial,
  UserProfile,
  UserRole,
} from '../types';

interface SettingsViewProps {
  profile: UserProfile;
  settings: SchoolSettings;
  activeAssessment: Assessment | null;
  assessments: Assessment[];
  sources: SourceMaterial[];
  onProfileUpdated: (next: UserProfile) => void;
  onSettingsUpdated: (next: SchoolSettings) => void;
  onChangeActiveModel: (model: AllowedModelId) => void;
  onReloadAll: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function SettingsView({
  profile,
  settings,
  activeAssessment,
  assessments,
  sources,
  onProfileUpdated,
  onSettingsUpdated,
  onChangeActiveModel,
  onReloadAll,
  onNotify,
}: SettingsViewProps) {
  const isAdmin = profile.role === 'wakasek_kurikulum';
  const isBootstrappedAdmin =
    profile.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  // Teacher profile form
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [nip, setNip] = useState(profile.nip);
  const [subject, setSubject] = useState(profile.subject);
  const [savingProfile, setSavingProfile] = useState(false);

  // School settings form (admin only)
  const [schoolDraft, setSchoolDraft] = useState<SchoolSettings>(settings);
  const [savingSchool, setSavingSchool] = useState(false);

  // RBAC users list (admin only)
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  // Backup/restore
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);

  useEffect(() => {
    setSchoolDraft(settings);
  }, [settings]);

  useEffect(() => {
    if (!isAdmin) return;
    setLoadingUsers(true);
    listAllUsers()
      .then((list) => setUsers(list))
      .catch((err) => onNotify(err instanceof Error ? err.message : 'Gagal memuat daftar pengguna.', 'error'))
      .finally(() => setLoadingUsers(false));
  }, [isAdmin]);

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      await updateOwnProfile(profile.uid, { displayName, nip, subject });
      onProfileUpdated({ ...profile, displayName, nip, subject });
      onNotify('Profil pengguna berhasil diperbarui.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan profil.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveSchool = async () => {
    if (!isAdmin) return;
    setSavingSchool(true);
    try {
      await saveSchoolSettings(schoolDraft, profile.uid);
      onSettingsUpdated(schoolDraft);
      onNotify('Pengaturan resmi sekolah berhasil disimpan.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan sekolah.', 'error');
    } finally {
      setSavingSchool(false);
    }
  };

  const handleRoleChange = async (target: UserProfile, nextRole: UserRole) => {
    try {
      await updateUserRoleByAdmin(target, nextRole, profile.uid, isBootstrappedAdmin);
      setUsers((prev) => prev.map((u) => (u.uid === target.uid ? { ...u, role: nextRole } : u)));
      onNotify(`Hak akses ${target.displayName} diperbarui menjadi ${ROLE_LABELS[nextRole]}.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah hak akses.', 'error');
    }
  };

  const handleDownloadBackup = async () => {
    setBackupBusy(true);
    try {
      const ownOrVisible = isAdmin
        ? assessments
        : assessments.filter((a) => a.ownerId === profile.uid);
      const bundled: BackupPayload['assessments'] = [];
      for (const a of ownOrVisible) {
        const qs = await listQuestions(a.id);
        bundled.push({ assessment: a, questions: qs });
      }
      const payload: BackupPayload = {
        version: '1.0',
        exportedAt: new Date().toISOString(),
        school: settings.schoolName,
        sourceMaterials: isAdmin ? sources : sources.filter((s) => s.ownerId === profile.uid),
        assessments: bundled,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const dateStr = new Date().toISOString().slice(0, 10);
      downloadBlob(blob, `backup_asesmen_smpn2darmaraja_${dateStr}.json`);
      onNotify(
        `Backup selesai (${bundled.length} asesmen, ${payload.sourceMaterials.length} sumber materi).`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat file backup.', 'error');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoreBusy(true);
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as Partial<BackupPayload>;
      if (!parsed || !Array.isArray(parsed.assessments) || !Array.isArray(parsed.sourceMaterials)) {
        throw new Error('Format file backup JSON tidak valid.');
      }

      const idMap = new Map<string, string>();
      let restoredSources = 0;
      for (const s of parsed.sourceMaterials.slice(0, 50)) {
        if (!s?.fileName || typeof s.extractedText !== 'string') continue;
        const created = await createSourceMaterial({
          ownerId: profile.uid,
          ownerName: profile.displayName,
          fileName: s.fileName,
          fileSize: s.fileSize || s.extractedText.length,
          fileType: s.fileType || 'TXT',
          mimeType: s.mimeType || 'text/plain',
          extractionMethod: s.extractionMethod || 'manual',
          status: s.status === 'error' ? 'error' : 'success',
          errorMessage: s.errorMessage || '',
          extractedText: s.extractedText,
          charCount: s.extractedText.length,
          pageOrSlideCount: s.pageOrSlideCount || 1,
          subject: s.subject || 'Umum',
          grade: s.grade || 'VIII',
          semester: s.semester || 'Ganjil',
          academicYear: s.academicYear || settings.defaultAcademicYear,
          tags: Array.isArray(s.tags) ? s.tags : [],
          sharedWithSchool: Boolean(s.sharedWithSchool),
        });
        if (s.id) idMap.set(s.id, created.id);
        restoredSources++;
      }

      let restoredAssessments = 0;
      for (const entry of parsed.assessments.slice(0, 30)) {
        const a = entry?.assessment;
        const qs = Array.isArray(entry?.questions) ? entry.questions : [];
        if (!a?.identity) continue;
        // Create parent first so Master Gate exists() succeeds
        const createdAsm = await createAssessment({
          ownerId: profile.uid,
          ownerName: profile.displayName,
          status: qs.length > 0 ? 'generated' : 'draft',
          identity: a.identity,
          sourceIds: (a.sourceIds || []).map((old) => idMap.get(old) || old).slice(0, 20),
          analysis: a.analysis ?? null,
          composition: a.composition,
          quality: a.quality,
          exportPrefs: a.exportPrefs,
          aiModel: a.aiModel === 'gemini-3.1-flash-lite' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen',
          questionCount: qs.length,
          totalWeight: qs.reduce((acc, q) => acc + (Number(q.weight) || 0), 0),
          validationSummary: a.validationSummary ?? null,
        });
        if (qs.length > 0) {
          await batchCreateQuestions(
            createdAsm.id,
            profile.uid,
            qs.slice(0, 100).map((q, idx) => ({
              type: q.type,
              orderIndex: q.orderIndex ?? idx,
              stimulus: q.stimulus || '',
              questionText: q.questionText || '',
              options: q.options || [],
              correctAnswer: q.correctAnswer || '',
              correctAnswers: q.correctAnswers || [],
              pgkVariant: q.pgkVariant || 'pernyataan_benar',
              bsAnswer: q.bsAnswer === 'Salah' ? 'Salah' : 'Benar',
              matchingLeft: q.matchingLeft || [],
              matchingRight: q.matchingRight || [],
              matchingKeys: q.matchingKeys || [],
              shortAnswerKey: q.shortAnswerKey || '',
              shortAnswerAlternatives: q.shortAnswerAlternatives || [],
              essayIdealAnswer: q.essayIdealAnswer || '',
              essayRubric: q.essayRubric || [],
              tujuanPembelajaran: q.tujuanPembelajaran || '',
              materi: q.materi || '',
              indikatorSoal: q.indikatorSoal || '',
              cognitiveLevel: q.cognitiveLevel || 'C2',
              difficulty: q.difficulty || 'Sedang',
              weight: Number(q.weight) || 1,
              sourceReference: q.sourceReference || '',
              explanation: q.explanation || '',
              locked: Boolean(q.locked),
              approved: Boolean(q.approved),
              validation: q.validation ?? null,
            }))
          );
        }
        restoredAssessments++;
      }

      await onReloadAll();
      onNotify(
        `Pemulihan selesai: ${restoredAssessments} asesmen dan ${restoredSources} sumber materi berhasil diimpor.`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memulihkan file backup.', 'error');
    } finally {
      setRestoreBusy(false);
      if (restoreInputRef.current) restoreInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs text-slate-500">Konfigurasi Sistem, Hak Akses & Cadangan Data</p>
        <h1 className="font-display text-2xl font-semibold text-[#0B1F3A] mt-0.5">Pengaturan</h1>
        <p className="text-sm text-slate-600 mt-1">
          Kelola profil penyusun, model AI, identitas resmi sekolah, hak akses pengguna, dan
          backup/pemulihan database.
        </p>
      </div>

      {/* 1. User Profile */}
      <div className="bg-white border border-[#DCE3EC] rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-[#DCE3EC]">
          <div>
            <h2 className="font-display text-base font-semibold text-[#0B1F3A]">Profil Pengguna</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {profile.email} · Peran: <strong className="text-[#0B1F3A]">{ROLE_LABELS[profile.role]}</strong>
            </p>
          </div>
          <button
            type="button"
            disabled={savingProfile}
            onClick={() => void handleSaveProfile()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132D52] disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {savingProfile ? 'Menyimpan...' : 'Simpan Profil'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Lengkap & Gelar
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#DCE3EC] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">NIP (opsional)</label>
            <input
              type="text"
              value={nip}
              onChange={(e) => setNip(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-[#DCE3EC] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Mata Pelajaran Utama
            </label>
            <input
              type="text"
              list="profile-subjects"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#DCE3EC] rounded-lg"
            />
            <datalist id="profile-subjects">
              {SUBJECT_OPTIONS.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>
        </div>
      </div>

      {/* 2. AI Model Selector (API Key stays exclusively server-side — no key input UI) */}
      <div className="bg-white border border-[#DCE3EC] rounded-xl p-6 space-y-4">
        <div className="pb-3 border-b border-[#DCE3EC]">
          <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
            Pengaturan Model AI (Sisi Server)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Seluruh permintaan OCR, analisis ATP, penyusunan soal, dan validasi diproses melalui
            server aplikasi yang terhubung secara aman ke Gemini API.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {ALLOWED_AI_MODELS.map((m) => {
            const active =
              (activeAssessment?.aiModel || settings.defaultAiModel) === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  onChangeActiveModel(m.id);
                  if (isAdmin) {
                    setSchoolDraft((prev) => ({ ...prev, defaultAiModel: m.id }));
                  }
                }}
                className={`text-left p-4 rounded-xl border transition-colors ${
                  active
                    ? 'border-[#1E40AF] bg-[#EFF4FF]'
                    : 'border-[#DCE3EC] bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[#0B1F3A]">{m.label}</p>
                  {active && (
                    <span className="text-xs font-medium text-[#1E40AF]">Aktif</span>
                  )}
                </div>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">{m.description}</p>
                <p className="font-mono text-[11px] text-slate-400 mt-2">{m.id}</p>
              </button>
            );
          })}
        </div>

        <p className="text-xs text-slate-500 leading-relaxed pt-1">
          Catatan integrasi: Kredensial layanan AI disimpan hanya pada variabel lingkungan server
          dan tidak pernah dikirim ke browser. Untuk pengelolaan kredensial lingkungan produksi,
          gunakan panel <strong>Settings → Secrets</strong>.
        </p>
      </div>

      {/* 3. School Settings (Admin / Wakasek Kurikulum) */}
      {isAdmin && (
        <div className="bg-white border border-[#DCE3EC] rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-[#DCE3EC]">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
                Identitas Kop Resmi & Kepala Sekolah
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Khusus Wakil Kepala Sekolah Bidang Kurikulum. Berlaku otomatis untuk seluruh
                dokumen ekspor sekolah.
              </p>
            </div>
            <button
              type="button"
              disabled={savingSchool}
              onClick={() => void handleSaveSchool()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E40AF] rounded-lg hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {savingSchool ? 'Menyimpan...' : 'Simpan Kop Sekolah'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Baris 1 Kop (Pemerintah Daerah)
              </label>
              <input
                type="text"
                value={schoolDraft.governmentHeader}
                onChange={(e) => setSchoolDraft({ ...schoolDraft, governmentHeader: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#DCE3EC] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Baris 2 Kop (Dinas)
              </label>
              <input
                type="text"
                value={schoolDraft.departmentHeader}
                onChange={(e) => setSchoolDraft({ ...schoolDraft, departmentHeader: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#DCE3EC] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Satuan Pendidikan
              </label>
              <input
                type="text"
                value={schoolDraft.schoolName}
                onChange={(e) => setSchoolDraft({ ...schoolDraft, schoolName: e.target.value })}
                className="w-full px-3 py-2 text-sm font-medium border border-[#DCE3EC] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tahun Ajaran Default
              </label>
              <input
                type="text"
                value={schoolDraft.defaultAcademicYear}
                onChange={(e) =>
                  setSchoolDraft({ ...schoolDraft, defaultAcademicYear: e.target.value })
                }
                className="w-full px-3 py-2 text-sm font-mono border border-[#DCE3EC] rounded-lg"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Alamat Lengkap pada Kop
              </label>
              <input
                type="text"
                value={schoolDraft.schoolAddress}
                onChange={(e) => setSchoolDraft({ ...schoolDraft, schoolAddress: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#DCE3EC] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Kepala Sekolah (tanda tangan kisi-kisi & kunci)
              </label>
              <input
                type="text"
                value={schoolDraft.principalName}
                onChange={(e) => setSchoolDraft({ ...schoolDraft, principalName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#DCE3EC] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                NIP Kepala Sekolah
              </label>
              <input
                type="text"
                value={schoolDraft.principalNip}
                onChange={(e) => setSchoolDraft({ ...schoolDraft, principalNip: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-[#DCE3EC] rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      {/* 4. RBAC User Management (Admin only) */}
      {isAdmin && (
        <div className="bg-white border border-[#DCE3EC] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#DCE3EC] flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#1E40AF]" />
            <div>
              <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
                Pengaturan Hak Akses Pengguna
              </h2>
              <p className="text-xs text-slate-500">
                Wakasek Kurikulum memiliki akses penuh; Penelaah dapat meninjau & memvalidasi semua
                soal; Guru mengelola perangkat masing-masing.
              </p>
            </div>
          </div>
          {loadingUsers ? (
            <p className="px-6 py-8 text-xs text-slate-500">Memuat daftar pengguna...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F9FC] border-b border-[#DCE3EC] text-slate-500">
                    <th className="py-3 px-6">Nama</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">Mapel</th>
                    <th className="py-3 px-6 text-right">Peran / Hak Akses</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => {
                    const isSelf = u.uid === profile.uid;
                    const isPrimaryAdmin =
                      u.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
                    return (
                      <tr key={u.uid}>
                        <td className="py-3 px-6 font-medium text-[#0B1F3A]">{u.displayName}</td>
                        <td className="py-3 px-4 font-mono text-slate-600">{u.email}</td>
                        <td className="py-3 px-4 text-slate-600">{u.subject || '-'}</td>
                        <td className="py-3 px-6 text-right">
                          <select
                            disabled={isSelf || isPrimaryAdmin}
                            value={u.role}
                            onChange={(e) => void handleRoleChange(u, e.target.value as UserRole)}
                            className="px-2.5 py-1 text-xs border border-[#DCE3EC] rounded-md bg-white disabled:bg-slate-50"
                          >
                            <option value="guru">Guru Mata Pelajaran</option>
                            <option value="penelaah">Penelaah / Reviewer</option>
                            {isBootstrappedAdmin && (
                              <option value="wakasek_kurikulum">Wakasek Kurikulum (Admin)</option>
                            )}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 5. Backup & Restore */}
      <div className="bg-white border border-[#DCE3EC] rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-[#DCE3EC]">
          <DatabaseBackup className="w-4 h-4 text-[#1E40AF]" />
          <div>
            <h2 className="font-display text-base font-semibold text-[#0B1F3A]">
              Backup & Pemulihan Data (JSON)
            </h2>
            <p className="text-xs text-slate-500">
              Unduh salinan cadangan seluruh asesmen, butir soal, dan sumber materi Anda atau
              pulihkan dari file cadangan sebelumnya.
            </p>
          </div>
        </div>

        <input
          ref={restoreInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleRestoreFile}
          className="hidden"
        />

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={backupBusy}
            onClick={() => void handleDownloadBackup()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132D52] disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            {backupBusy ? 'Menyiapkan Backup...' : 'Unduh Backup Lengkap (.json)'}
          </button>

          <button
            type="button"
            disabled={restoreBusy}
            onClick={() => restoreInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-[#0B1F3A] bg-white border border-[#DCE3EC] rounded-lg hover:bg-slate-50 disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            {restoreBusy ? 'Memulihkan Data...' : 'Pulihkan dari File Backup (.json)'}
          </button>
        </div>
      </div>
    </div>
  );
}
