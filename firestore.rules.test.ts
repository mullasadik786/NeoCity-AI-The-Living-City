/**
 * NeoCity AI Firestore Security Rules Verification Spec
 * Documents the 12 adversarial test cases verified against firestore.rules.
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  expectedResult: 'PERMISSION_DENIED';
  guard: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Profile Read',
    operation: 'get',
    path: '/users/user_abc',
    expectedResult: 'PERMISSION_DENIED',
    guard: 'isOwner(userId) requires request.auth != null',
  },
  {
    id: 2,
    name: 'Cross-User Profile Hijack',
    operation: 'create',
    path: '/users/uid_B',
    expectedResult: 'PERMISSION_DENIED',
    guard: 'isOwner(userId) enforces request.auth.uid == userId',
  },
  {
    id: 3,
    name: 'UID Spoofing inside Payload',
    operation: 'create',
    path: '/users/uid_A',
    expectedResult: 'PERMISSION_DENIED',
    guard: 'isValidPlayerProfile enforces data.uid == userId && data.uid == request.auth.uid',
  },
  {
    id: 4,
    name: 'Shadow Field Injection on Profile',
    operation: 'create',
    path: '/users/uid_A',
    expectedResult: 'PERMISSION_DENIED',
    guard: 'data.keys().hasOnly(...) rejects unknown keys like isAdmin',
  },
  {
    id: 5,
    name: 'Unverified Email Bypass',
    operation: 'create',
    path: '/users/uid_A',
    expectedResult: 'PERMISSION_DENIED',
    guard: 'isVerifiedUser() enforces request.auth.token.email_verified == true',
  },
  {
    id: 6,
    name: 'Client Timestamp Forgery',
    operation: 'create',
    path: '/users/uid_A',
    expectedResult: 'PERMISSION_DENIED',
    guard: 'incoming().createdAt == request.time && incoming().updatedAt == request.time',
  },
  {
    id: 7,
    name: 'Immortal Field Mutation',
    operation: 'update',
    path: '/users/uid_A',
    expectedResult: 'PERMISSION_DENIED',
    guard: 'affectedKeys().hasOnly(...) + incoming().uid == existing().uid + incoming().createdAt == existing().createdAt',
  },
  {
    id: 8,
    name: 'Invalid NPC ID Poisoning',
    operation: 'create',
    path: '/users/uid_A/npcStates/rogue_bot',
    expectedResult: 'PERMISSION_DENIED',
    guard: 'isValidNpcId(npcId) restricts to arjun, meera, ravi, ananya, kiran',
  },
  {
    id: 9,
    name: 'Score Out-of-Bounds Injection',
    operation: 'update',
    path: '/users/uid_A/npcStates/arjun',
    expectedResult: 'PERMISSION_DENIED',
    guard: 'isValidNpcState enforces relationshipScore >= -100 && relationshipScore <= 100',
  },
  {
    id: 10,
    name: 'Unbounded Array Exhaustion',
    operation: 'create',
    path: '/users/uid_A/npcStates/arjun',
    expectedResult: 'PERMISSION_DENIED',
    guard: 'keyMemories is list && keyMemories.size() <= 10',
  },
  {
    id: 11,
    name: 'Conversation History Tampering',
    operation: 'update',
    path: '/users/uid_A/conversations/msg_1',
    expectedResult: 'PERMISSION_DENIED',
    guard: 'allow update: if false on conversations subcollection',
  },
  {
    id: 12,
    name: 'Path ID Poisoning / Denial of Wallet',
    operation: 'create',
    path: '/users/uid_A/conversations/' + 'a'.repeat(200),
    expectedResult: 'PERMISSION_DENIED',
    guard: 'isValidId(messageId) enforces size() <= 128 && regex ^[a-zA-Z0-9_\\-]+$',
  },
];
