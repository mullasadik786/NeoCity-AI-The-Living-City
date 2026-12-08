# NeoCity AI Security Specification

## 1. Data Invariants
1. A `PlayerProfile` at `/users/{userId}` can only be read, created, or updated by the verified authenticated user whose `request.auth.uid == userId` and `uid == request.auth.uid`.
2. An `NpcRelationshipState` at `/users/{userId}/npcStates/{npcId}` cannot exist without a valid parent `/users/{userId}` document, `npcId` in `['arjun', 'meera', 'ravi', 'ananya', 'kiran']`, and `ownerId == request.auth.uid`.
3. A `ConversationMessage` at `/users/{userId}/conversations/{messageId}` is immutable after creation (`update` denied), must belong to a valid parent `/users/{userId}` document, and must have `ownerId == request.auth.uid`.
4. All string fields enforce strict `.size()` upper bounds, all numeric scores enforce range bounds (`relationshipScore` in `[-100, 100]`, `relationshipDelta` in `[-20, 20]`, `cityReputation` in `[-100, 1000]`), and all timestamps must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Profile Read**: Unauthenticated client requests `GET /users/user_abc` -> `PERMISSION_DENIED`.
2. **Cross-User Profile Hijack**: User A (`uid_A`) tries `CREATE /users/uid_B` with `{ uid: 'uid_B', ... }` -> `PERMISSION_DENIED`.
3. **UID Spoofing inside Payload**: User A (`uid_A`) tries `CREATE /users/uid_A` with `{ uid: 'uid_B', ... }` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Profile**: User A sends `{ ..., isAdmin: true }` to `/users/uid_A` -> `PERMISSION_DENIED` (`hasOnly` rejects unknown fields).
5. **Unverified Email Bypass**: Authenticated user with `email_verified: false` tries `CREATE /users/uid_A` -> `PERMISSION_DENIED`.
6. **Client Timestamp Forgery**: User A sends `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
7. **Immortal Field Mutation**: User A tries `UPDATE /users/uid_A` changing `uid` or `createdAt` -> `PERMISSION_DENIED`.
8. **Invalid NPC ID Poisoning**: User A tries `CREATE /users/uid_A/npcStates/rogue_bot` -> `PERMISSION_DENIED`.
9. **Score Out-of-Bounds Injection**: User A sets `relationshipScore: 999999` on `/users/uid_A/npcStates/arjun` -> `PERMISSION_DENIED`.
10. **Unbounded Array Exhaustion**: User A sends `keyMemories` with 50 items to `/users/uid_A/npcStates/arjun` -> `PERMISSION_DENIED`.
11. **Conversation History Tampering**: User A tries `UPDATE /users/uid_A/conversations/msg_1` to alter past dialogue -> `PERMISSION_DENIED`.
12. **Path ID Poisoning / Denial of Wallet**: User A tries `CREATE /users/uid_A/conversations/<1500_char_id>` -> `PERMISSION_DENIED` (`isValidId` rejects IDs > 128 chars or invalid characters).
