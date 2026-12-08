/**
 * Firestore Security Rules — Dirty Dozen Structural & Specification Test Cases
 * Run with Firebase Emulator Suite (`@firebase/rules-unit-testing`) when testing locally.
 */
import fs from 'node:fs';
import path from 'node:path';

export interface RuleTestCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  guardPattern: RegExp;
}

export const DIRTY_DOZEN_TESTS: RuleTestCase[] = [
  {
    id: 1,
    name: 'Self-privilege escalation on /users create (role: wakasek_kurikulum)',
    collection: '/users/{userId}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    guardPattern: /incoming\(\)\.role\s*==\s*'guru'/,
  },
  {
    id: 2,
    name: 'Role tampering on /users update by non-admin owner',
    collection: '/users/{userId}',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    guardPattern: /incoming\(\)\.role\s*==\s*existing\(\)\.role/,
  },
  {
    id: 3,
    name: 'Unverified admin email spoof attack (email_verified == false)',
    collection: 'global',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    guardPattern: /request\.auth\.token\.email_verified\s*==\s*true/,
  },
  {
    id: 4,
    name: 'PII cross-user list scraping on /users',
    collection: '/users/{userId}',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    guardPattern: /allow list:\s*if isAdmin\(\);/,
  },
  {
    id: 5,
    name: 'Shadow ghost field injection via hasOnly gate',
    collection: '/assessments/{assessmentId}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    guardPattern: /data\.keys\(\)\.hasOnly\(/,
  },
  {
    id: 6,
    name: 'ID poisoning guard (regex + max 128 chars)',
    collection: 'global',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    guardPattern: /id\.size\(\)\s*<=\s*128\s*&&\s*id\.matches/,
  },
  {
    id: 7,
    name: 'Client timestamp spoofing on create/update',
    collection: 'global',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    guardPattern: /incoming\(\)\.createdAt\s*==\s*request\.time/,
  },
  {
    id: 8,
    name: 'Ownership hijack on /sourceMaterials create',
    collection: '/sourceMaterials/{sourceId}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    guardPattern: /incoming\(\)\.ownerId\s*==\s*request\.auth\.uid/,
  },
  {
    id: 9,
    name: 'Ownership transfer on /assessments update',
    collection: '/assessments/{assessmentId}',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    guardPattern: /incoming\(\)\.ownerId\s*==\s*existing\(\)\.ownerId/,
  },
  {
    id: 10,
    name: 'Orphaned question subcollection write (Master Gate parent exists check)',
    collection: '/assessments/{assessmentId}/questions/{questionId}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    guardPattern: /exists\(\/databases\/\$\(database\)\/documents\/assessments\/\$\(assessmentId\)\)/,
  },
  {
    id: 11,
    name: 'Oversized array/string exhaustion cap on questions & sourceIds',
    collection: '/assessments/{assessmentId}',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    guardPattern: /isStringListBounded\(data\.sourceIds,\s*20\)/,
  },
  {
    id: 12,
    name: 'Terminal state mutation block when status == locked',
    collection: '/assessments/{assessmentId}',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    guardPattern: /existing\(\)\.status\s*!=\s*'locked'/,
  },
];

export function verifyRulesInvariants(): void {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');
  for (const tc of DIRTY_DOZEN_TESTS) {
    if (!tc.guardPattern.test(rules)) {
      throw new Error(`Security invariant failed [#${tc.id}]: ${tc.name}`);
    }
  }
}
