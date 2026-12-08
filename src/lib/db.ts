import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_SCHOOL_SETTINGS,
  QUESTION_TYPE_ORDER,
} from '../constants';
import {
  Assessment,
  Question,
  SchoolSettings,
  SourceMaterial,
  UserProfile,
  UserRole,
} from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';

function makeSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function clampStr(val: unknown, max: number, fallback = ''): string {
  const s = typeof val === 'string' ? val : fallback;
  return s.length > max ? s.slice(0, max) : s;
}

function clampNum(val: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

// ---------- Users & RBAC ----------
export async function ensureUserProfile(firebaseUser: {
  uid: string;
  displayName: string | null;
  email: string | null;
}): Promise<UserProfile> {
  const path = `users/${firebaseUser.uid}`;
  const ref = doc(db, 'users', firebaseUser.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const isBootstrap =
      (firebaseUser.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
    const profilePayload = {
      uid: firebaseUser.uid,
      displayName: clampStr(firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Guru SMPN 2', 120),
      email: clampStr(firebaseUser.email || '', 200),
      nip: '',
      subject: '',
      role: (isBootstrap ? 'wakasek_kurikulum' : 'guru') as UserRole,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profilePayload);
    return {
      ...profilePayload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateOwnProfile(
  uid: string,
  updates: { displayName: string; nip: string; subject: string }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: clampStr(updates.displayName.trim() || 'Guru', 120),
      nip: clampStr(updates.nip.trim(), 40),
      subject: clampStr(updates.subject.trim(), 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listAllUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateUserRoleByAdmin(
  targetUser: UserProfile,
  newRole: UserRole,
  actingAdminUid: string,
  isBootstrappedAdmin: boolean
): Promise<void> {
  const path = `users/${targetUser.uid}`;
  try {
    await updateDoc(doc(db, 'users', targetUser.uid), {
      role: newRole,
      updatedAt: serverTimestamp(),
    });
    if (isBootstrappedAdmin && targetUser.uid !== actingAdminUid) {
      const adminRef = doc(db, 'admins', targetUser.uid);
      if (newRole === 'wakasek_kurikulum') {
        await setDoc(adminRef, {
          uid: targetUser.uid,
          email: clampStr(targetUser.email, 200),
          grantedBy: actingAdminUid,
          createdAt: serverTimestamp(),
        });
      } else {
        try {
          await deleteDoc(adminRef);
        } catch {
          // Ignore if admin doc does not exist
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------- School Settings ----------
export async function loadSchoolSettings(): Promise<SchoolSettings> {
  const path = 'schoolSettings/default';
  try {
    const snap = await getDoc(doc(db, 'schoolSettings', 'default'));
    if (snap.exists()) {
      return { ...DEFAULT_SCHOOL_SETTINGS, ...(snap.data() as Partial<SchoolSettings>) };
    }
    return { ...DEFAULT_SCHOOL_SETTINGS };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveSchoolSettings(
  settings: SchoolSettings,
  adminUid: string
): Promise<void> {
  const path = 'schoolSettings/default';
  try {
    const payload = {
      id: 'default',
      governmentHeader: clampStr(settings.governmentHeader, 160, DEFAULT_SCHOOL_SETTINGS.governmentHeader),
      departmentHeader: clampStr(settings.departmentHeader, 160, DEFAULT_SCHOOL_SETTINGS.departmentHeader),
      schoolName: clampStr(settings.schoolName, 160, DEFAULT_SCHOOL_SETTINGS.schoolName),
      schoolAddress: clampStr(settings.schoolAddress, 300, DEFAULT_SCHOOL_SETTINGS.schoolAddress),
      principalName: clampStr(settings.principalName, 120, 'Kepala Sekolah'),
      principalNip: clampStr(settings.principalNip, 40),
      defaultAcademicYear: clampStr(settings.defaultAcademicYear, 20, '2026/2027'),
      defaultCurriculum: clampStr(settings.defaultCurriculum, 80, 'Kurikulum Merdeka'),
      defaultAiModel:
        settings.defaultAiModel === 'gemini-3.1-flash-lite'
          ? 'gemini-3.1-flash-lite'
          : 'gemini-4-hydrogen',
      defaultMarginsMm: {
        top: clampNum(settings.defaultMarginsMm?.top, 5, 45, 15),
        bottom: clampNum(settings.defaultMarginsMm?.bottom, 5, 45, 15),
        left: clampNum(settings.defaultMarginsMm?.left, 5, 45, 18),
        right: clampNum(settings.defaultMarginsMm?.right, 5, 45, 15),
      },
      defaultFontFamily: ['Times New Roman', 'Calibri', 'Arial', 'Georgia'].includes(
        settings.defaultFontFamily
      )
        ? settings.defaultFontFamily
        : 'Times New Roman',
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'schoolSettings', 'default'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------- Source Materials ----------
export async function listSourceMaterials(
  uid: string,
  role: UserRole
): Promise<SourceMaterial[]> {
  const path = 'sourceMaterials';
  try {
    if (role === 'wakasek_kurikulum' || role === 'penelaah') {
      const snap = await getDocs(query(collection(db, path), limit(120)));
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SourceMaterial, 'id'>) }));
    }
    // For regular teachers: fetch own sources + school-shared sources cleanly matching allow list
    const [ownSnap, sharedSnap] = await Promise.all([
      getDocs(query(collection(db, path), where('ownerId', '==', uid), limit(80))),
      getDocs(query(collection(db, path), where('sharedWithSchool', '==', true), limit(80))),
    ]);
    const map = new Map<string, SourceMaterial>();
    for (const d of ownSnap.docs) {
      map.set(d.id, { id: d.id, ...(d.data() as Omit<SourceMaterial, 'id'>) });
    }
    for (const d of sharedSnap.docs) {
      map.set(d.id, { id: d.id, ...(d.data() as Omit<SourceMaterial, 'id'>) });
    }
    return Array.from(map.values());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSourceMaterial(
  data: Omit<SourceMaterial, 'id' | 'createdAt' | 'updatedAt'>
): Promise<SourceMaterial> {
  const id = makeSafeId('src');
  const path = `sourceMaterials/${id}`;
  try {
    const cleanText = clampStr(data.extractedText, 155000);
    const payload = {
      ownerId: data.ownerId,
      ownerName: clampStr(data.ownerName, 120),
      fileName: clampStr(data.fileName || 'dokumen.txt', 200),
      fileSize: clampNum(data.fileSize, 0, 20000000, cleanText.length),
      fileType: clampStr(data.fileType || 'TXT', 24),
      mimeType: clampStr(data.mimeType || 'text/plain', 120),
      extractionMethod: ['docx', 'pdf', 'xlsx', 'pptx', 'txt', 'ocr_gemini', 'manual'].includes(
        data.extractionMethod
      )
        ? data.extractionMethod
        : 'txt',
      status: data.status === 'error' ? 'error' : 'success',
      errorMessage: clampStr(data.errorMessage, 500),
      extractedText: cleanText,
      charCount: cleanText.length,
      pageOrSlideCount: clampNum(data.pageOrSlideCount, 0, 2000, 1),
      subject: clampStr(data.subject, 120),
      grade: (['VII', 'VIII', 'IX'].includes(data.grade) ? data.grade : 'VIII') as
        | 'VII'
        | 'VIII'
        | 'IX',
      semester: (data.semester === 'Genap' ? 'Genap' : 'Ganjil') as 'Ganjil' | 'Genap',
      academicYear: clampStr(data.academicYear || '2026/2027', 20),
      tags: (Array.isArray(data.tags) ? data.tags : [])
        .map((t) => clampStr(String(t).trim(), 40))
        .filter(Boolean)
        .slice(0, 10),
      sharedWithSchool: Boolean(data.sharedWithSchool),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'sourceMaterials', id), payload);
    return {
      id,
      ...(payload as unknown as Omit<SourceMaterial, 'id'>),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSourceMaterial(
  id: string,
  updates: Partial<
    Pick<
      SourceMaterial,
      | 'fileName'
      | 'extractedText'
      | 'subject'
      | 'grade'
      | 'semester'
      | 'academicYear'
      | 'tags'
      | 'sharedWithSchool'
      | 'status'
      | 'errorMessage'
      | 'extractionMethod'
      | 'fileSize'
      | 'fileType'
      | 'mimeType'
      | 'pageOrSlideCount'
    >
  >
): Promise<void> {
  const path = `sourceMaterials/${id}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.fileName !== undefined) clean.fileName = clampStr(updates.fileName, 200);
    if (updates.extractedText !== undefined) {
      const t = clampStr(updates.extractedText, 155000);
      clean.extractedText = t;
      clean.charCount = t.length;
    }
    if (updates.subject !== undefined) clean.subject = clampStr(updates.subject, 120);
    if (updates.grade !== undefined) clean.grade = updates.grade;
    if (updates.semester !== undefined) clean.semester = updates.semester;
    if (updates.academicYear !== undefined) clean.academicYear = clampStr(updates.academicYear, 20);
    if (updates.tags !== undefined) {
      clean.tags = updates.tags
        .map((t) => clampStr(String(t).trim(), 40))
        .filter(Boolean)
        .slice(0, 10);
    }
    if (updates.sharedWithSchool !== undefined) clean.sharedWithSchool = Boolean(updates.sharedWithSchool);
    if (updates.status !== undefined) clean.status = updates.status;
    if (updates.errorMessage !== undefined) clean.errorMessage = clampStr(updates.errorMessage, 500);
    if (updates.extractionMethod !== undefined) clean.extractionMethod = updates.extractionMethod;
    if (updates.fileSize !== undefined) clean.fileSize = clampNum(updates.fileSize, 0, 20000000, 0);
    if (updates.fileType !== undefined) clean.fileType = clampStr(updates.fileType, 24);
    if (updates.mimeType !== undefined) clean.mimeType = clampStr(updates.mimeType, 120);
    if (updates.pageOrSlideCount !== undefined) {
      clean.pageOrSlideCount = clampNum(updates.pageOrSlideCount, 0, 2000, 1);
    }
    await updateDoc(doc(db, 'sourceMaterials', id), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSourceMaterial(id: string): Promise<void> {
  const path = `sourceMaterials/${id}`;
  try {
    await deleteDoc(doc(db, 'sourceMaterials', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Assessments ----------
export async function listAssessments(uid: string, role: UserRole): Promise<Assessment[]> {
  const path = 'assessments';
  try {
    const q =
      role === 'wakasek_kurikulum' || role === 'penelaah'
        ? query(collection(db, path), limit(100))
        : query(collection(db, path), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Assessment, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createAssessment(
  data: Omit<Assessment, 'id' | 'createdAt' | 'updatedAt'>
): Promise<Assessment> {
  const id = makeSafeId('asm');
  const path = `assessments/${id}`;
  try {
    const payload = {
      ownerId: data.ownerId,
      ownerName: clampStr(data.ownerName, 120),
      status: data.status === 'generated' ? 'generated' : 'draft',
      identity: data.identity,
      sourceIds: (Array.isArray(data.sourceIds) ? data.sourceIds : []).slice(0, 20),
      analysis: data.analysis ?? null,
      composition: data.composition,
      quality: data.quality,
      exportPrefs: data.exportPrefs,
      aiModel: data.aiModel === 'gemini-3.1-flash-lite' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen',
      questionCount: clampNum(data.questionCount, 0, 120, 0),
      totalWeight: clampNum(data.totalWeight, 0, 1000, 0),
      validationSummary: data.validationSummary ?? null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'assessments', id), payload);
    return {
      id,
      ...(payload as unknown as Omit<Assessment, 'id'>),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAssessment(
  id: string,
  updates: Partial<
    Pick<
      Assessment,
      | 'ownerName'
      | 'status'
      | 'identity'
      | 'sourceIds'
      | 'analysis'
      | 'composition'
      | 'quality'
      | 'exportPrefs'
      | 'aiModel'
      | 'questionCount'
      | 'totalWeight'
      | 'validationSummary'
    >
  >
): Promise<void> {
  const path = `assessments/${id}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.ownerName !== undefined) clean.ownerName = clampStr(updates.ownerName, 120);
    if (updates.status !== undefined) clean.status = updates.status;
    if (updates.identity !== undefined) clean.identity = updates.identity;
    if (updates.sourceIds !== undefined) clean.sourceIds = updates.sourceIds.slice(0, 20);
    if (updates.analysis !== undefined) clean.analysis = updates.analysis;
    if (updates.composition !== undefined) clean.composition = updates.composition;
    if (updates.quality !== undefined) clean.quality = updates.quality;
    if (updates.exportPrefs !== undefined) clean.exportPrefs = updates.exportPrefs;
    if (updates.aiModel !== undefined) clean.aiModel = updates.aiModel;
    if (updates.questionCount !== undefined) {
      clean.questionCount = clampNum(updates.questionCount, 0, 120, 0);
    }
    if (updates.totalWeight !== undefined) {
      clean.totalWeight = clampNum(updates.totalWeight, 0, 1000, 0);
    }
    if (updates.validationSummary !== undefined) clean.validationSummary = updates.validationSummary;
    await updateDoc(doc(db, 'assessments', id), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAssessmentWithQuestions(assessmentId: string): Promise<void> {
  const path = `assessments/${assessmentId}`;
  try {
    // Delete child questions first while parent exists (Master Gate requirement)
    const qSnap = await getDocs(
      query(collection(db, 'assessments', assessmentId, 'questions'), limit(200))
    );
    const docs = qSnap.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'assessments', assessmentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Questions Subcollection ----------
function sanitizeQuestionPayload(
  q: Omit<Question, 'id' | 'createdAt' | 'updatedAt'>,
  assessmentId: string,
  ownerId: string,
  includeCreateTimestamp: boolean
) {
  const base: Record<string, unknown> = {
    assessmentId,
    ownerId,
    type: QUESTION_TYPE_ORDER.includes(q.type) ? q.type : 'PG',
    orderIndex: clampNum(q.orderIndex, 0, 500, 0),
    stimulus: clampStr(q.stimulus, 8000),
    questionText: clampStr(q.questionText, 8000),
    options: (Array.isArray(q.options) ? q.options : []).slice(0, 6).map((o, idx) => ({
      key: clampStr(o.key || String.fromCharCode(65 + idx), 4),
      text: clampStr(o.text, 2000),
    })),
    correctAnswer: clampStr(q.correctAnswer, 8),
    correctAnswers: (Array.isArray(q.correctAnswers) ? q.correctAnswers : [])
      .map((a) => clampStr(String(a), 8))
      .slice(0, 6),
    pgkVariant: ['pernyataan_benar', 'kombinasi_jawaban', 'ya_tidak_multi'].includes(q.pgkVariant)
      ? q.pgkVariant
      : 'pernyataan_benar',
    bsAnswer: q.bsAnswer === 'Salah' ? 'Salah' : 'Benar',
    matchingLeft: (Array.isArray(q.matchingLeft) ? q.matchingLeft : []).slice(0, 15).map((m, i) => ({
      id: clampStr(m.id || String(i + 1), 8),
      text: clampStr(m.text, 1000),
    })),
    matchingRight: (Array.isArray(q.matchingRight) ? q.matchingRight : [])
      .slice(0, 15)
      .map((m, i) => ({
        id: clampStr(m.id || String.fromCharCode(65 + i), 8),
        text: clampStr(m.text, 1000),
      })),
    matchingKeys: (Array.isArray(q.matchingKeys) ? q.matchingKeys : []).slice(0, 15).map((k) => ({
      leftId: clampStr(k.leftId, 8),
      rightId: clampStr(k.rightId, 8),
    })),
    shortAnswerKey: clampStr(q.shortAnswerKey, 500),
    shortAnswerAlternatives: (Array.isArray(q.shortAnswerAlternatives)
      ? q.shortAnswerAlternatives
      : []
    )
      .map((s) => clampStr(String(s), 200))
      .filter(Boolean)
      .slice(0, 10),
    essayIdealAnswer: clampStr(q.essayIdealAnswer, 10000),
    essayRubric: (Array.isArray(q.essayRubric) ? q.essayRubric : []).slice(0, 10).map((r) => ({
      kriteria: clampStr(r.kriteria, 300),
      skorMaksimal: clampNum(r.skorMaksimal, 0, 100, 1),
      deskriptor: clampStr(r.deskriptor, 1000),
    })),
    tujuanPembelajaran: clampStr(q.tujuanPembelajaran, 1500),
    materi: clampStr(q.materi, 500),
    indikatorSoal: clampStr(q.indikatorSoal, 1500),
    cognitiveLevel: ['C1', 'C2', 'C3', 'C4', 'C5', 'C6'].includes(q.cognitiveLevel)
      ? q.cognitiveLevel
      : 'C2',
    difficulty: ['Mudah', 'Sedang', 'Sulit'].includes(q.difficulty) ? q.difficulty : 'Sedang',
    weight: clampNum(q.weight, 0, 100, 1),
    sourceReference: clampStr(q.sourceReference, 300),
    explanation: clampStr(q.explanation, 4000),
    locked: Boolean(q.locked),
    approved: Boolean(q.approved),
    validation: q.validation ?? null,
    updatedAt: serverTimestamp(),
  };
  if (includeCreateTimestamp) {
    base.createdAt = serverTimestamp();
  }
  return base;
}

export async function listQuestions(assessmentId: string): Promise<Question[]> {
  const path = `assessments/${assessmentId}/questions`;
  try {
    const snap = await getDocs(
      query(collection(db, 'assessments', assessmentId, 'questions'), limit(120))
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Question, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createQuestionDoc(
  assessmentId: string,
  ownerId: string,
  q: Omit<Question, 'id' | 'assessmentId' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<Question> {
  const id = makeSafeId('q');
  const path = `assessments/${assessmentId}/questions/${id}`;
  try {
    const payload = sanitizeQuestionPayload(
      { ...q, assessmentId, ownerId },
      assessmentId,
      ownerId,
      true
    );
    await setDoc(doc(db, 'assessments', assessmentId, 'questions', id), payload);
    return {
      id,
      ...(payload as unknown as Omit<Question, 'id'>),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function batchCreateQuestions(
  assessmentId: string,
  ownerId: string,
  items: Omit<Question, 'id' | 'assessmentId' | 'ownerId' | 'createdAt' | 'updatedAt'>[]
): Promise<Question[]> {
  const path = `assessments/${assessmentId}/questions`;
  const created: Question[] = [];
  try {
    for (let i = 0; i < items.length; i += 200) {
      const slice = items.slice(i, i + 200);
      const batch = writeBatch(db);
      for (const q of slice) {
        const id = makeSafeId('q');
        const payload = sanitizeQuestionPayload(
          { ...q, assessmentId, ownerId },
          assessmentId,
          ownerId,
          true
        );
        batch.set(doc(db, 'assessments', assessmentId, 'questions', id), payload);
        created.push({
          id,
          ...(payload as unknown as Omit<Question, 'id'>),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
      await batch.commit();
    }
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateQuestionDoc(
  assessmentId: string,
  question: Question
): Promise<void> {
  const path = `assessments/${assessmentId}/questions/${question.id}`;
  try {
    const payload = sanitizeQuestionPayload(question, assessmentId, question.ownerId, false);
    delete payload.assessmentId;
    delete payload.ownerId;
    await updateDoc(doc(db, 'assessments', assessmentId, 'questions', question.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateQuestionValidationOnly(
  assessmentId: string,
  questionId: string,
  validation: Question['validation'],
  approved?: boolean
): Promise<void> {
  const path = `assessments/${assessmentId}/questions/${questionId}`;
  try {
    const clean: Record<string, unknown> = {
      validation,
      updatedAt: serverTimestamp(),
    };
    if (approved !== undefined) clean.approved = approved;
    await updateDoc(doc(db, 'assessments', assessmentId, 'questions', questionId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function batchDeleteQuestions(
  assessmentId: string,
  questionIds: string[]
): Promise<void> {
  if (questionIds.length === 0) return;
  const path = `assessments/${assessmentId}/questions`;
  try {
    for (let i = 0; i < questionIds.length; i += 200) {
      const batch = writeBatch(db);
      questionIds.slice(i, i + 200).forEach((qid) => {
        batch.delete(doc(db, 'assessments', assessmentId, 'questions', qid));
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function batchUpdateQuestionOrders(
  assessmentId: string,
  updates: { id: string; orderIndex: number }[]
): Promise<void> {
  if (updates.length === 0) return;
  const path = `assessments/${assessmentId}/questions`;
  try {
    const batch = writeBatch(db);
    for (const u of updates) {
      batch.update(doc(db, 'assessments', assessmentId, 'questions', u.id), {
        orderIndex: u.orderIndex,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function duplicateAssessmentInDb(
  sourceAssessment: Assessment,
  newOwnerId: string,
  newOwnerName: string,
  newAcademicYear: string,
  newTitleSuffix = ''
): Promise<{ assessment: Assessment; questions: Question[] }> {
  const oldQuestions = await listQuestions(sourceAssessment.id);
  const newIdentity = {
    ...sourceAssessment.identity,
    academicYear: newAcademicYear,
    authorName: newOwnerName || sourceAssessment.identity.authorName,
    customAssessmentTitle: newTitleSuffix
      ? `${sourceAssessment.identity.customAssessmentTitle || sourceAssessment.identity.fullDocumentTitle} ${newTitleSuffix}`.trim()
      : sourceAssessment.identity.customAssessmentTitle,
    fullDocumentTitle: newTitleSuffix
      ? `${sourceAssessment.identity.fullDocumentTitle} ${newTitleSuffix}`.trim()
      : sourceAssessment.identity.fullDocumentTitle,
  };
  // Step 1: Create parent assessment FIRST so Master Gate exists() passes
  const createdAssessment = await createAssessment({
    ownerId: newOwnerId,
    ownerName: newOwnerName,
    status: oldQuestions.length > 0 ? 'generated' : 'draft',
    identity: newIdentity,
    sourceIds: [...sourceAssessment.sourceIds],
    analysis: sourceAssessment.analysis,
    composition: sourceAssessment.composition,
    quality: sourceAssessment.quality,
    exportPrefs: sourceAssessment.exportPrefs,
    aiModel: sourceAssessment.aiModel,
    questionCount: oldQuestions.length,
    totalWeight: oldQuestions.reduce((acc, q) => acc + (Number(q.weight) || 0), 0),
    validationSummary: null,
  });

  // Step 2: Copy child questions into the newly created assessment
  const createdQuestions =
    oldQuestions.length > 0
      ? await batchCreateQuestions(
          createdAssessment.id,
          newOwnerId,
          oldQuestions.map((q) => ({
            type: q.type,
            orderIndex: q.orderIndex,
            stimulus: q.stimulus,
            questionText: q.questionText,
            options: q.options,
            correctAnswer: q.correctAnswer,
            correctAnswers: q.correctAnswers,
            pgkVariant: q.pgkVariant,
            bsAnswer: q.bsAnswer,
            matchingLeft: q.matchingLeft,
            matchingRight: q.matchingRight,
            matchingKeys: q.matchingKeys,
            shortAnswerKey: q.shortAnswerKey,
            shortAnswerAlternatives: q.shortAnswerAlternatives,
            essayIdealAnswer: q.essayIdealAnswer,
            essayRubric: q.essayRubric,
            tujuanPembelajaran: q.tujuanPembelajaran,
            materi: q.materi,
            indikatorSoal: q.indikatorSoal,
            cognitiveLevel: q.cognitiveLevel,
            difficulty: q.difficulty,
            weight: q.weight,
            sourceReference: q.sourceReference,
            explanation: q.explanation,
            locked: false,
            approved: false,
            validation: null,
          }))
        )
      : [];

  return { assessment: createdAssessment, questions: createdQuestions };
}
