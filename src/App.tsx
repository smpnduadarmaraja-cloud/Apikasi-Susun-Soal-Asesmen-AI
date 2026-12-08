import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  Archive,
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  CreditCard,
  Download,
  FileEdit,
  FilePlus2,
  FileText,
  FolderUp,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Printer,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Table2,
  X,
} from 'lucide-react';
import {
  createDefaultComposition,
  createDefaultExportPrefs,
  createDefaultIdentity,
  createDefaultQuality,
  DEFAULT_SCHOOL_SETTINGS,
  ROLE_LABELS,
  SCHOOL_CREST_URL,
} from './constants';
import {
  batchDeleteQuestions,
  batchUpdateQuestionOrders,
  createAssessment,
  createQuestionDoc,
  deleteAssessmentWithQuestions,
  duplicateAssessmentInDb,
  ensureUserProfile,
  listAssessments,
  listQuestions,
  listSourceMaterials,
  loadSchoolSettings,
  updateAssessment,
  updateQuestionDoc,
  updateQuestionValidationOnly,
} from './lib/db';
import {
  auth,
  formatFriendlyError,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import { round1, sortAndNumberQuestions } from './lib/helpers';
import {
  AllowedModelId,
  Assessment,
  AssessmentIdentity,
  CompositionConfig,
  ExportPreferences,
  NavSection,
  QualityConfig,
  Question,
  QuestionType,
  QuestionValidation,
  SchoolSettings,
  SourceAnalysis,
  SourceMaterial,
  UserProfile,
  ValidationSummary,
} from './types';

import { AnalysisView } from './components/AnalysisView';
import { AnswerKeyView } from './components/AnswerKeyView';
import { ArchiveView } from './components/ArchiveView';
import { CompositionView } from './components/CompositionView';
import { DashboardView } from './components/DashboardView';
import { EditorView } from './components/EditorView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExportView } from './components/ExportView';
import { GeneratorView } from './components/GeneratorView';
import { IdentityView } from './components/IdentityView';
import { KartuSoalView } from './components/KartuSoalView';
import { KisiKisiView } from './components/KisiKisiView';
import { AuthNotice, LoginView } from './components/LoginView';
import { PreviewPrintView } from './components/PreviewPrintView';
import { SettingsView } from './components/SettingsView';
import { SourcesView } from './components/SourcesView';
import { ValidationView } from './components/ValidationView';

interface NavGroup {
  label: string;
  items: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Ringkasan',
    items: [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'Persiapan',
    items: [
      { id: 'identitas', label: 'Identitas Asesmen', icon: FileText },
      { id: 'sumber', label: 'Sumber Materi', icon: FolderUp },
      { id: 'analisis', label: 'Analisis ATP & Materi', icon: BrainCircuit },
    ],
  },
  {
    label: 'Perancangan & AI',
    items: [
      { id: 'komposisi', label: 'Komposisi Soal', icon: SlidersHorizontal },
      { id: 'generator', label: 'Generator Soal AI', icon: Sparkles },
    ],
  },
  {
    label: 'Kurasi & Validasi',
    items: [
      { id: 'editor', label: 'Editor Soal', icon: FileEdit },
      { id: 'validasi', label: 'Validasi Soal', icon: ShieldCheck },
    ],
  },
  {
    label: 'Perangkat Asesmen',
    items: [
      { id: 'kisikisi', label: 'Kisi-Kisi', icon: Table2 },
      { id: 'kunci', label: 'Kunci Jawaban', icon: KeyRound },
      { id: 'kartu', label: 'Kartu Soal', icon: CreditCard },
      { id: 'preview', label: 'Preview dan Cetak', icon: Printer },
      { id: 'ekspor', label: 'Ekspor Dokumen', icon: Download },
    ],
  },
  {
    label: 'Manajemen',
    items: [
      { id: 'arsip', label: 'Arsip Asesmen', icon: Archive },
      { id: 'pengaturan', label: 'Pengaturan', icon: Settings },
    ],
  },
];

const SECTION_TITLES: Record<NavSection, string> = {
  dashboard: 'Dashboard',
  identitas: 'Identitas Asesmen',
  sumber: 'Sumber Materi',
  analisis: 'Analisis ATP dan Materi',
  komposisi: 'Komposisi Soal',
  generator: 'Generator Soal AI',
  editor: 'Editor Soal',
  validasi: 'Validasi Soal',
  kisikisi: 'Kisi-Kisi',
  kunci: 'Kunci Jawaban',
  kartu: 'Kartu Soal',
  preview: 'Preview dan Cetak',
  ekspor: 'Ekspor Dokumen',
  arsip: 'Arsip Asesmen',
  pengaturan: 'Pengaturan',
};

interface ToastMsg {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

const LAST_ACTIVE_STORAGE_KEY = 'smpn2darmaraja_last_assessment_id';

function AppWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [authNotice, setAuthNotice] = useState<AuthNotice | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<SchoolSettings>(DEFAULT_SCHOOL_SETTINGS);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [sources, setSources] = useState<SourceMaterial[]>([]);
  const [activeAssessmentId, setActiveAssessmentId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [loadingQuestions, setLoadingQuestions] = useState(false);

  const [section, setSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [focusQuestionId, setFocusQuestionId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const [logoErr, setLogoErr] = useState(false);

  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((text: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4600);
  }, []);

  // Auth subscription gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
      if (user) {
        setAuthNotice(null);
      } else {
        setProfile(null);
        setAssessments([]);
        setSources([]);
        setQuestions([]);
        setActiveAssessmentId(null);
      }
    });
    return unsub;
  }, []);

  const loadWorkspaceData = useCallback(
    async (user: User) => {
      setLoadingData(true);
      setAuthNotice(null);
      try {
        const userProfile = await ensureUserProfile(user);
        setProfile(userProfile);

        const [schoolCfg, asmList, srcList] = await Promise.all([
          loadSchoolSettings(),
          listAssessments(userProfile.uid, userProfile.role),
          listSourceMaterials(userProfile.uid, userProfile.role),
        ]);
        setSettings(schoolCfg);
        setAssessments(asmList);
        setSources(srcList);

        const rememberedId = (() => {
          try {
            return localStorage.getItem(LAST_ACTIVE_STORAGE_KEY);
          } catch {
            return null;
          }
        })();

        if (rememberedId && asmList.some((a) => a.id === rememberedId)) {
          setActiveAssessmentId(rememberedId);
        } else if (asmList.length > 0) {
          setActiveAssessmentId(asmList[0].id);
        } else {
          setActiveAssessmentId(null);
        }
      } catch (err) {
        const msg = formatFriendlyError(err);
        setAuthNotice({ message: msg, tone: 'error' });
        notify(msg, 'error');
      } finally {
        setLoadingData(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    if (authReady && fbUser) {
      void loadWorkspaceData(fbUser);
    }
  }, [authReady, fbUser, loadWorkspaceData]);

  // Load questions whenever active assessment changes
  useEffect(() => {
    if (!activeAssessmentId || !fbUser) {
      setQuestions([]);
      return;
    }
    try {
      localStorage.setItem(LAST_ACTIVE_STORAGE_KEY, activeAssessmentId);
    } catch {
      // Ignore storage failures inside restricted iframes
    }
    let cancelled = false;
    setLoadingQuestions(true);
    listQuestions(activeAssessmentId)
      .then((list) => {
        if (!cancelled) setQuestions(list);
      })
      .catch((err) => {
        if (!cancelled) notify(formatFriendlyError(err), 'error');
      })
      .finally(() => {
        if (!cancelled) setLoadingQuestions(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeAssessmentId, fbUser, notify]);

  const activeAssessment = useMemo(
    () => assessments.find((a) => a.id === activeAssessmentId) || null,
    [assessments, activeAssessmentId]
  );

  const selectedSources = useMemo(() => {
    if (!activeAssessment) return [];
    const set = new Set(activeAssessment.sourceIds);
    return sources.filter((s) => set.has(s.id));
  }, [activeAssessment, sources]);

  const isAdmin = profile?.role === 'wakasek_kurikulum';
  const isPenelaah = profile?.role === 'penelaah';
  const readOnlyActive = useMemo(() => {
    if (!activeAssessment || !profile) return true;
    if (isAdmin) return false;
    if (activeAssessment.status === 'locked') return true;
    return activeAssessment.ownerId !== profile.uid;
  }, [activeAssessment, profile, isAdmin]);

  const canValidateActive = useMemo(() => {
    if (!activeAssessment || !profile) return false;
    if (isAdmin) return true;
    if (activeAssessment.status === 'locked') return false;
    return activeAssessment.ownerId === profile.uid || isPenelaah;
  }, [activeAssessment, profile, isAdmin, isPenelaah]);

  // Debounced autosave for active assessment document
  const queueAssessmentSave = useCallback(
    (
      id: string,
      patch: Partial<
        Pick<
          Assessment,
          | 'identity'
          | 'sourceIds'
          | 'composition'
          | 'quality'
          | 'exportPrefs'
          | 'aiModel'
          | 'status'
        >
      >,
      immediate = false
    ) => {
      setAssessments((prev) =>
        prev.map((a) =>
          a.id === id ? { ...a, ...patch, updatedAt: new Date().toISOString() } : a
        )
      );
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
      }
      const run = async () => {
        setSaveState('saving');
        try {
          await updateAssessment(id, patch);
          setSaveState('saved');
          setTimeout(() => setSaveState('idle'), 2400);
        } catch (err) {
          setSaveState('idle');
          notify(formatFriendlyError(err), 'error');
        }
      };
      if (immediate) {
        void run();
      } else {
        setSaveState('saving');
        autosaveTimerRef.current = setTimeout(() => {
          void run();
        }, 1100);
      }
    },
    [notify]
  );

  // Flush timer cleanup on unmount
  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    };
  }, []);

  const handleCreateAssessment = async () => {
    if (!profile) return;
    try {
      setSaveState('saving');
      const created = await createAssessment({
        ownerId: profile.uid,
        ownerName: profile.displayName,
        status: 'draft',
        identity: createDefaultIdentity(
          profile.displayName,
          profile.nip,
          profile.subject || 'Ilmu Pengetahuan Alam (IPA)',
          settings.defaultAcademicYear,
          settings.defaultCurriculum
        ),
        sourceIds: [],
        analysis: null,
        composition: createDefaultComposition(),
        quality: createDefaultQuality(),
        exportPrefs: {
          ...createDefaultExportPrefs(),
          marginTopMm: settings.defaultMarginsMm.top,
          marginBottomMm: settings.defaultMarginsMm.bottom,
          marginLeftMm: settings.defaultMarginsMm.left,
          marginRightMm: settings.defaultMarginsMm.right,
          fontFamily: settings.defaultFontFamily,
        },
        aiModel: settings.defaultAiModel || 'gemini-4-hydrogen',
        questionCount: 0,
        totalWeight: 0,
        validationSummary: null,
      });
      setAssessments((prev) => [created, ...prev]);
      setActiveAssessmentId(created.id);
      setQuestions([]);
      setSection('identitas');
      setSaveState('saved');
      notify('Asesmen baru dibuat. Lanjutkan mengisi identitas asesmen.', 'success');
    } catch (err) {
      setSaveState('idle');
      notify(formatFriendlyError(err), 'error');
    }
  };

  const syncAssessmentTotals = async (
    assessmentId: string,
    qList: Question[],
    extraStatus?: Assessment['status']
  ) => {
    const qCount = qList.length;
    const totalW = round1(qList.reduce((acc, q) => acc + (Number(q.weight) || 0), 0));
    const patch: Partial<Assessment> = { questionCount: qCount, totalWeight: totalW };
    if (extraStatus) patch.status = extraStatus;
    await updateAssessment(assessmentId, patch);
    setAssessments((prev) =>
      prev.map((a) =>
        a.id === assessmentId
          ? { ...a, ...patch, updatedAt: new Date().toISOString() }
          : a
      )
    );
  };

  const handleSignIn = async () => {
    setAuthNotice(null);
    const result = await signInWithGoogle();
    if (result.status === 'cancelled' && result.message) {
      setAuthNotice({
        message: result.message,
        tone: 'warning',
        suggestNewTab: result.suggestNewTab,
      });
    } else if (result.status === 'error' && result.message) {
      setAuthNotice({
        message: result.message,
        tone: 'error',
        suggestNewTab: result.suggestNewTab,
      });
    }
  };

  // --- Gate 1: Auth loading ---
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F7F9FC] flex items-center justify-center text-sm text-slate-600">
        Memuat ruang kerja SMP Negeri 2 Darmaraja...
      </div>
    );
  }

  // --- Gate 2: Sign in screen ---
  if (!fbUser) {
    return (
      <LoginView
        onSignIn={handleSignIn}
        notice={authNotice}
        onDismissNotice={() => setAuthNotice(null)}
      />
    );
  }

  // --- Gate 3: Workspace loading ---
  if (loadingData || !profile) {
    return (
      <div className="min-h-screen bg-[#F7F9FC] flex flex-col items-center justify-center gap-3 p-6 text-center">
        <div className="w-8 h-8 border-2 border-[#0B1F3A] border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-medium text-[#0B1F3A]">
          Menyiapkan database asesmen & pustaka materi...
        </p>
        {authNotice && (
          <div className="max-w-md mt-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {authNotice.message}
            <div className="mt-2 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => void loadWorkspaceData(fbUser)}
                className="underline font-medium"
              >
                Coba lagi
              </button>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="underline"
              >
                Keluar
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  const needsActiveAssessment =
    section !== 'dashboard' && section !== 'arsip' && section !== 'pengaturan';

  const navigate = (next: NavSection) => {
    setSection(next);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  return (
    <div className="min-h-screen bg-[#F7F9FC] flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="no-print fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar (Deep Navy) */}
      <aside
        className={`no-print fixed lg:sticky top-0 left-0 z-50 h-screen w-[264px] shrink-0 bg-[#0B1F3A] text-white flex flex-col transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="flex items-center gap-3 text-left min-w-0"
          >
            <div className="w-9 h-9 rounded-lg bg-white p-1 shrink-0 flex items-center justify-center">
              {!logoErr ? (
                <img
                  src={SCHOOL_CREST_URL}
                  alt="Logo SMPN 2 Darmaraja"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoErr(true)}
                  className="w-full h-full object-contain"
                />
              ) : (
                <BookOpen className="w-5 h-5 text-[#0B1F3A]" />
              )}
            </div>
            <div className="min-w-0">
              <p className="font-display font-semibold text-sm tracking-tight text-white truncate">
                SMPN 2 Darmaraja
              </p>
              <p className="text-[11px] text-[#D4AF5A] truncate">Asesmen Sumatif AI</p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1 text-slate-300 hover:text-white"
            aria-label="Tutup menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Active project compact selector */}
        <div className="px-4 py-3 border-b border-white/10">
          <label className="block text-[10px] text-slate-300 mb-1">Proyek Asesmen Aktif</label>
          <select
            value={activeAssessmentId || ''}
            onChange={(e) => {
              if (e.target.value) setActiveAssessmentId(e.target.value);
            }}
            className="w-full px-2.5 py-1.5 text-xs bg-[#132D52] text-white border border-white/15 rounded-md focus:outline-none focus:border-[#D4AF5A] truncate"
          >
            {assessments.length === 0 ? (
              <option value="">Belum ada asesmen</option>
            ) : (
              assessments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.identity.subject} · Kls {a.identity.grade} ({a.identity.academicYear})
                </option>
              ))
            )}
          </select>
        </div>

        {/* 15 Navigation Menu Items */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="px-2.5 text-[11px] font-medium text-slate-400 mb-1.5">
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = section === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => navigate(item.id)}
                        className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#1D3E6E] text-white'
                            : 'text-slate-300 hover:bg-white/5 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              active ? 'text-[#D4AF5A]' : 'text-slate-400'
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.id === 'sumber' && activeAssessment && activeAssessment.sourceIds.length > 0 && (
                          <span className="font-mono text-[10px] text-slate-300 tabular-nums">
                            {activeAssessment.sourceIds.length}
                          </span>
                        )}
                        {item.id === 'editor' && questions.length > 0 && (
                          <span className="font-mono text-[10px] text-slate-300 tabular-nums">
                            {questions.length}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Signed-in user footer */}
        <div className="px-4 py-3 border-t border-white/10 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-white truncate">{profile.displayName}</p>
            <p className="text-[10px] text-slate-400 truncate">{ROLE_LABELS[profile.role]}</p>
          </div>
          <button
            type="button"
            onClick={() => void signOutUser()}
            title="Keluar akun"
            className="p-2 text-slate-300 hover:text-white hover:bg-white/10 rounded-md shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean top bar (3 zones max: breadcrumb / autosave / primary CTA) */}
        <header className="no-print sticky top-0 z-30 h-14 bg-white/95 backdrop-blur border-b border-[#DCE3EC] px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-[#0B1F3A] rounded-md"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0 truncate">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                SMPN 2 Darmaraja
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-medium text-[#0B1F3A] truncate">
                {SECTION_TITLES[section]}
              </span>
              {activeAssessment && section !== 'dashboard' && section !== 'arsip' && section !== 'pengaturan' && (
                <>
                  <span className="text-slate-300 hidden md:inline">·</span>
                  <span className="text-xs text-slate-500 hidden md:inline truncate max-w-[260px]">
                    {activeAssessment.identity.subject} (Kls {activeAssessment.identity.grade})
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            {saveState !== 'idle' && (
              <span className="text-xs text-slate-500 hidden sm:inline-flex items-center gap-1 whitespace-nowrap">
                {saveState === 'saving' ? (
                  'Menyimpan otomatis...'
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    Tersimpan
                  </>
                )}
              </span>
            )}
            <button
              type="button"
              onClick={() => void handleCreateAssessment()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132D52] transition-colors whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              Asesmen Baru
            </button>
          </div>
        </header>

        {/* Viewport content */}
        <main className="flex-1 w-full max-w-[1260px] mx-auto px-4 sm:px-8 py-7 print-sheet">
          {readOnlyActive && activeAssessment && needsActiveAssessment && (
            <div className="no-print mb-6 px-4 py-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              {activeAssessment.status === 'locked'
                ? 'Asesmen ini berstatus Terkunci Arsip (hanya Wakasek Kurikulum yang dapat membuka kembali kunci).'
                : isPenelaah
                ? 'Anda masuk sebagai Penelaah Soal (mode baca & validasi).'
                : 'Asesmen ini dibuat oleh guru lain (mode baca). Anda dapat menduplikasinya di menu Arsip Asesmen.'}
            </div>
          )}

          {needsActiveAssessment && !activeAssessment ? (
            <div className="bg-white border border-[#DCE3EC] rounded-xl px-6 py-20 text-center max-w-xl mx-auto my-8">
              <FileText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <h2 className="font-display text-lg font-semibold text-[#0B1F3A]">
                Belum Ada Proyek Asesmen Aktif
              </h2>
              <p className="text-sm text-slate-500 mt-1 mb-6">
                Buat asesmen baru terlebih dahulu untuk mengisi identitas, mengunggah ATP dan sumber
                materi, lalu menyusun soal berbantuan AI.
              </p>
              <button
                type="button"
                onClick={() => void handleCreateAssessment()}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E40AF] rounded-lg hover:bg-[#1D4ED8]"
              >
                <FilePlus2 className="w-4 h-4" />
                Buat Asesmen Baru
              </button>
            </div>
          ) : loadingQuestions && needsActiveAssessment && !['identitas', 'sumber', 'analisis', 'komposisi'].includes(section) ? (
            <div className="py-20 text-center text-sm text-slate-500">
              Memuat butir soal asesmen...
            </div>
          ) : (
            <>
              {section === 'dashboard' && (
                <DashboardView
                  profile={profile}
                  assessments={assessments}
                  sources={sources}
                  activeAssessment={activeAssessment}
                  activeQuestions={questions}
                  onNavigate={navigate}
                  onCreateAssessment={() => void handleCreateAssessment()}
                  onSelectAssessment={(a) => setActiveAssessmentId(a.id)}
                />
              )}

              {section === 'identitas' && activeAssessment && (
                <IdentityView
                  assessment={activeAssessment}
                  settings={settings}
                  readOnly={readOnlyActive}
                  onChangeIdentity={(identity: AssessmentIdentity) =>
                    queueAssessmentSave(activeAssessment.id, { identity })
                  }
                  onSaveNow={() =>
                    queueAssessmentSave(
                      activeAssessment.id,
                      { identity: activeAssessment.identity },
                      true
                    )
                  }
                  onNavigate={navigate}
                />
              )}

              {section === 'sumber' && activeAssessment && (
                <SourcesView
                  profile={profile}
                  assessment={activeAssessment}
                  sources={sources}
                  readOnly={readOnlyActive}
                  onSourcesChange={setSources}
                  onToggleSourceId={(sourceId) => {
                    const exists = activeAssessment.sourceIds.includes(sourceId);
                    const nextIds = exists
                      ? activeAssessment.sourceIds.filter((id) => id !== sourceId)
                      : [...activeAssessment.sourceIds, sourceId].slice(0, 20);
                    queueAssessmentSave(activeAssessment.id, { sourceIds: nextIds }, true);
                  }}
                  onSelectMultipleSourceIds={(sourceIds) =>
                    queueAssessmentSave(activeAssessment.id, { sourceIds: sourceIds.slice(0, 20) }, true)
                  }
                  onNavigate={navigate}
                  onNotify={notify}
                />
              )}

              {section === 'analisis' && activeAssessment && (
                <AnalysisView
                  assessment={activeAssessment}
                  selectedSources={selectedSources}
                  readOnly={readOnlyActive}
                  onSaveAnalysis={async (analysis: SourceAnalysis) => {
                    await updateAssessment(activeAssessment.id, { analysis });
                    setAssessments((prev) =>
                      prev.map((a) =>
                        a.id === activeAssessment.id
                          ? { ...a, analysis, updatedAt: new Date().toISOString() }
                          : a
                      )
                    );
                  }}
                  onNavigate={navigate}
                  onNotify={notify}
                />
              )}

              {section === 'komposisi' && activeAssessment && (
                <CompositionView
                  assessment={activeAssessment}
                  readOnly={readOnlyActive}
                  onChangeComposition={(composition: CompositionConfig) =>
                    queueAssessmentSave(activeAssessment.id, { composition })
                  }
                  onChangeQuality={(quality: QualityConfig) =>
                    queueAssessmentSave(activeAssessment.id, { quality })
                  }
                  onNavigate={navigate}
                  onNotify={notify}
                />
              )}

              {section === 'generator' && activeAssessment && (
                <GeneratorView
                  profile={profile}
                  assessment={activeAssessment}
                  selectedSources={selectedSources}
                  questions={questions}
                  readOnly={readOnlyActive}
                  onQuestionsReplaced={async (nextQuestions, nextStatus) => {
                    setQuestions(nextQuestions);
                    await syncAssessmentTotals(activeAssessment.id, nextQuestions, nextStatus);
                  }}
                  onNavigate={navigate}
                  onNotify={notify}
                />
              )}

              {section === 'editor' && activeAssessment && (
                <EditorView
                  assessment={activeAssessment}
                  questions={questions}
                  selectedSources={selectedSources}
                  focusQuestionId={focusQuestionId}
                  readOnly={readOnlyActive}
                  onAddQuestion={async (blank) => {
                    try {
                      const created = await createQuestionDoc(
                        activeAssessment.id,
                        profile.uid,
                        blank
                      );
                      const nextList = [...questions, created];
                      setQuestions(nextList);
                      await syncAssessmentTotals(activeAssessment.id, nextList);
                      notify('Butir soal manual ditambahkan.', 'success');
                      return created;
                    } catch (err) {
                      notify(formatFriendlyError(err), 'error');
                      return null;
                    }
                  }}
                  onUpdateQuestion={async (updated) => {
                    await updateQuestionDoc(activeAssessment.id, updated);
                    const nextList = questions.map((q) => (q.id === updated.id ? updated : q));
                    setQuestions(nextList);
                    await syncAssessmentTotals(activeAssessment.id, nextList);
                  }}
                  onDeleteQuestion={async (qid) => {
                    try {
                      await batchDeleteQuestions(activeAssessment.id, [qid]);
                      const nextList = questions.filter((q) => q.id !== qid);
                      setQuestions(nextList);
                      await syncAssessmentTotals(activeAssessment.id, nextList);
                      notify('Butir soal telah dihapus.', 'info');
                    } catch (err) {
                      notify(formatFriendlyError(err), 'error');
                    }
                  }}
                  onMoveQuestion={async (qid, dir) => {
                    const target = questions.find((q) => q.id === qid);
                    if (!target) return;
                    const sameType = sortAndNumberQuestions(
                      questions.filter((q) => q.type === target.type)
                    );
                    const idx = sameType.findIndex((q) => q.id === qid);
                    const swapIdx = dir === 'up' ? idx - 1 : idx + 1;
                    if (swapIdx < 0 || swapIdx >= sameType.length) return;
                    const reordered = [...sameType];
                    [reordered[idx], reordered[swapIdx]] = [reordered[swapIdx], reordered[idx]];
                    const updates = reordered.map((q, i) => ({ id: q.id, orderIndex: i }));
                    try {
                      await batchUpdateQuestionOrders(activeAssessment.id, updates);
                      const mapIdx = new Map(updates.map((u) => [u.id, u.orderIndex]));
                      setQuestions((prev) =>
                        prev.map((q) =>
                          mapIdx.has(q.id) ? { ...q, orderIndex: mapIdx.get(q.id)! } : q
                        )
                      );
                    } catch (err) {
                      notify(formatFriendlyError(err), 'error');
                    }
                  }}
                  onNavigate={navigate}
                  onNotify={notify}
                />
              )}

              {section === 'validasi' && activeAssessment && (
                <ValidationView
                  assessment={activeAssessment}
                  questions={questions}
                  selectedSources={selectedSources}
                  canValidate={canValidateActive}
                  onSaveValidationResults={async (
                    results: (QuestionValidation & { id: string })[],
                    summary: ValidationSummary
                  ) => {
                    const byId = new Map(results.map((r) => [r.id, r]));
                    for (const q of questions) {
                      const v = byId.get(q.id);
                      if (v) {
                        const cleanVal: QuestionValidation = {
                          status: v.status,
                          catatan: v.catatan,
                          saranPerbaikan: v.saranPerbaikan,
                          checks: v.checks,
                          validatedAt: v.validatedAt,
                        };
                        await updateQuestionValidationOnly(activeAssessment.id, q.id, cleanVal);
                      }
                    }
                    setQuestions((prev) =>
                      prev.map((q) => {
                        const v = byId.get(q.id);
                        return v
                          ? {
                              ...q,
                              validation: {
                                status: v.status,
                                catatan: v.catatan,
                                saranPerbaikan: v.saranPerbaikan,
                                checks: v.checks,
                                validatedAt: v.validatedAt,
                              },
                            }
                          : q;
                      })
                    );
                    await updateAssessment(activeAssessment.id, {
                      validationSummary: summary,
                      status:
                        activeAssessment.status === 'final' || activeAssessment.status === 'locked'
                          ? activeAssessment.status
                          : 'validated',
                    });
                    setAssessments((prev) =>
                      prev.map((a) =>
                        a.id === activeAssessment.id
                          ? {
                              ...a,
                              validationSummary: summary,
                              status:
                                a.status === 'final' || a.status === 'locked'
                                  ? a.status
                                  : 'validated',
                            }
                          : a
                      )
                    );
                  }}
                  onOpenQuestionInEditor={(qid) => {
                    setFocusQuestionId(qid);
                    navigate('editor');
                  }}
                  onNavigate={navigate}
                  onNotify={notify}
                />
              )}

              {section === 'kisikisi' && activeAssessment && (
                <KisiKisiView
                  assessment={activeAssessment}
                  questions={questions}
                  settings={settings}
                  onNotify={notify}
                />
              )}

              {section === 'kunci' && activeAssessment && (
                <AnswerKeyView
                  assessment={activeAssessment}
                  questions={questions}
                  settings={settings}
                  readOnly={readOnlyActive}
                  onBulkUpdateTypeWeight={async (type: QuestionType, weightPerQuestion: number) => {
                    try {
                      const targets = questions.filter((q) => q.type === type);
                      for (const q of targets) {
                        await updateQuestionDoc(activeAssessment.id, {
                          ...q,
                          weight: weightPerQuestion,
                        });
                      }
                      const nextList = questions.map((q) =>
                        q.type === type ? { ...q, weight: weightPerQuestion } : q
                      );
                      setQuestions(nextList);
                      await syncAssessmentTotals(activeAssessment.id, nextList);
                      notify(
                        `Skor seluruh soal ${type} diperbarui menjadi ${weightPerQuestion}.`,
                        'success'
                      );
                    } catch (err) {
                      notify(formatFriendlyError(err), 'error');
                    }
                  }}
                  onNotify={notify}
                />
              )}

              {section === 'kartu' && activeAssessment && (
                <KartuSoalView
                  assessment={activeAssessment}
                  questions={questions}
                  settings={settings}
                  onNotify={notify}
                />
              )}

              {section === 'preview' && activeAssessment && (
                <PreviewPrintView
                  assessment={activeAssessment}
                  questions={questions}
                  settings={settings}
                  readOnly={readOnlyActive}
                  onChangeExportPrefs={(exportPrefs: ExportPreferences) =>
                    queueAssessmentSave(activeAssessment.id, { exportPrefs })
                  }
                  onNotify={notify}
                />
              )}

              {section === 'ekspor' && activeAssessment && (
                <ExportView
                  assessment={activeAssessment}
                  questions={questions}
                  settings={settings}
                  readOnly={readOnlyActive}
                  onChangeExportPrefs={(exportPrefs: ExportPreferences) =>
                    queueAssessmentSave(activeAssessment.id, { exportPrefs })
                  }
                  onNotify={notify}
                />
              )}

              {section === 'arsip' && (
                <ArchiveView
                  profile={profile}
                  assessments={assessments}
                  activeAssessmentId={activeAssessmentId}
                  onCreateNew={() => void handleCreateAssessment()}
                  onOpenAssessment={(a, target = 'identitas') => {
                    setActiveAssessmentId(a.id);
                    navigate(target);
                  }}
                  onDuplicateAssessment={async (src, newYear, suffix) => {
                    try {
                      const res = await duplicateAssessmentInDb(
                        src,
                        profile.uid,
                        profile.displayName,
                        newYear,
                        suffix
                      );
                      setAssessments((prev) => [res.assessment, ...prev]);
                      setActiveAssessmentId(res.assessment.id);
                      setQuestions(res.questions);
                      notify(
                        `Asesmen berhasil diduplikasi untuk TA ${newYear} (${res.questions.length} soal).`,
                        'success'
                      );
                      navigate('identitas');
                    } catch (err) {
                      notify(formatFriendlyError(err), 'error');
                    }
                  }}
                  onDeleteAssessment={async (target) => {
                    try {
                      await deleteAssessmentWithQuestions(target.id);
                      const remaining = assessments.filter((a) => a.id !== target.id);
                      setAssessments(remaining);
                      if (activeAssessmentId === target.id) {
                        setActiveAssessmentId(remaining[0]?.id || null);
                      }
                      notify('Asesmen telah dihapus dari arsip.', 'info');
                    } catch (err) {
                      notify(formatFriendlyError(err), 'error');
                    }
                  }}
                  onChangeStatus={async (target, nextStatus) => {
                    try {
                      await updateAssessment(target.id, { status: nextStatus });
                      setAssessments((prev) =>
                        prev.map((a) => (a.id === target.id ? { ...a, status: nextStatus } : a))
                      );
                      notify('Status arsip asesmen diperbarui.', 'success');
                    } catch (err) {
                      notify(formatFriendlyError(err), 'error');
                    }
                  }}
                />
              )}

              {section === 'pengaturan' && (
                <SettingsView
                  profile={profile}
                  settings={settings}
                  activeAssessment={activeAssessment}
                  assessments={assessments}
                  sources={sources}
                  onProfileUpdated={setProfile}
                  onSettingsUpdated={setSettings}
                  onChangeActiveModel={(model: AllowedModelId) => {
                    if (activeAssessment && !readOnlyActive) {
                      queueAssessmentSave(activeAssessment.id, { aiModel: model }, true);
                      notify(`Model AI proyek aktif diubah ke ${model}.`, 'success');
                    }
                  }}
                  onReloadAll={() => loadWorkspaceData(fbUser)}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Subtle Toast Notifications */}
      {toasts.length > 0 && (
        <div className="no-print fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto px-4 py-3 rounded-lg border text-xs leading-relaxed shadow-sm flex items-start justify-between gap-3 ${
                t.tone === 'success'
                  ? 'bg-emerald-950 text-white border-emerald-800'
                  : t.tone === 'error'
                  ? 'bg-red-950 text-white border-red-800'
                  : 'bg-[#0B1F3A] text-white border-[#1D3E6E]'
              }`}
            >
              <span>{t.text}</span>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="text-white/70 hover:text-white shrink-0"
                aria-label="Tutup notifikasi"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppWorkspace />
    </ErrorBoundary>
  );
}
