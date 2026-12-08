import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  NPCS,
  computeTrustTier,
  type ConversationMessageData,
  type NpcId,
  type NpcStateData,
  type PlayerProfileData,
} from '../shared/npcs';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const;

export type OperationTypeValue = (typeof OperationType)[keyof typeof OperationType];

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationTypeValue;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationTypeValue,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function subscribeAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

function clampInt(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

function clip(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

export function createDefaultPlayerProfile(uid: string, displayName = 'Operative'): PlayerProfileData {
  return {
    uid,
    displayName: clip(displayName || 'Operative', 80),
    playerLevel: 1,
    xp: 0,
    cityReputation: 15,
    interactionCount: 0,
    activeDistrict: NPCS[0].district,
  };
}

export function createDefaultNpcStates(ownerId: string): Record<NpcId, NpcStateData> {
  const map = {} as Record<NpcId, NpcStateData>;
  for (const npc of NPCS) {
    map[npc.id] = {
      ownerId,
      npcId: npc.id,
      relationshipScore: npc.initialScore,
      emotionalState: npc.initialEmotion,
      trustTier: computeTrustTier(npc.initialScore),
      memorySummary: `${npc.name} has not yet formed long-term memories about you.`,
      keyMemories: [],
      interactionCount: 0,
      lastTopic: 'First Contact',
    };
  }
  return map;
}

export function createInitialMessages(ownerId: string): ConversationMessageData[] {
  const baseTime = Date.now();
  return NPCS.map((npc, idx) => ({
    id: `init_${npc.id}`,
    ownerId,
    npcId: npc.id,
    sender: 'npc' as const,
    text: npc.initialGreeting,
    emotion: npc.initialEmotion,
    relationshipDelta: 0,
    memoryNote: '',
    district: npc.district,
    createdAtMs: baseTime - (NPCS.length - idx) * 1000,
  }));
}

export interface LoadedSimulationData {
  profile: PlayerProfileData;
  npcStates: Record<NpcId, NpcStateData>;
  messages: ConversationMessageData[];
}

export async function loadOrInitializeCloudState(
  user: User,
  seedFromLocal?: LoadedSimulationData
): Promise<LoadedSimulationData> {
  const uid = user.uid;
  const userPath = `users/${uid}`;

  try {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);

    if (!userSnap.exists()) {
      const baseProfile = seedFromLocal
        ? { ...seedFromLocal.profile, uid, displayName: clip(user.displayName || seedFromLocal.profile.displayName || 'Operative', 80) }
        : createDefaultPlayerProfile(uid, user.displayName || 'Operative');

      const baseNpcStates = seedFromLocal ? seedFromLocal.npcStates : createDefaultNpcStates(uid);
      const baseMessages = seedFromLocal ? seedFromLocal.messages.slice(-40) : createInitialMessages(uid);

      await setDoc(userRef, {
        uid,
        displayName: clip(baseProfile.displayName, 80),
        playerLevel: clampInt(baseProfile.playerLevel, 1, 100),
        xp: clampInt(baseProfile.xp, 0, 1000000),
        cityReputation: clampInt(baseProfile.cityReputation, -100, 1000),
        interactionCount: clampInt(baseProfile.interactionCount, 0, 100000),
        activeDistrict: clip(baseProfile.activeDistrict || NPCS[0].district, 64),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const batch = writeBatch(db);
      const normalizedStates = {} as Record<NpcId, NpcStateData>;
      for (const npc of NPCS) {
        const st = baseNpcStates[npc.id] || createDefaultNpcStates(uid)[npc.id];
        const cleanState: NpcStateData = {
          ownerId: uid,
          npcId: npc.id,
          relationshipScore: clampInt(st.relationshipScore, -100, 100),
          emotionalState: clip(st.emotionalState || npc.initialEmotion, 40),
          trustTier: clip(computeTrustTier(st.relationshipScore), 40),
          memorySummary: clip(st.memorySummary || '', 1500),
          keyMemories: (st.keyMemories || []).slice(0, 10).map((m) => clip(m, 240)),
          interactionCount: clampInt(st.interactionCount, 0, 10000),
          lastTopic: clip(st.lastTopic || 'First Contact', 160),
        };
        normalizedStates[npc.id] = cleanState;
        batch.set(doc(db, 'users', uid, 'npcStates', npc.id), {
          ...cleanState,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const normalizedMessages: ConversationMessageData[] = [];
      for (let i = 0; i < baseMessages.length; i++) {
        const msg = baseMessages[i];
        const msgId = `msg_${Date.now()}_${i}`;
        const cleanMsg: ConversationMessageData = {
          id: msgId,
          ownerId: uid,
          npcId: msg.npcId,
          sender: msg.sender,
          text: clip(msg.text, 4000),
          emotion: clip(msg.emotion || 'Calm', 40),
          relationshipDelta: clampInt(msg.relationshipDelta, -20, 20),
          memoryNote: clip(msg.memoryNote || '', 300),
          district: clip(msg.district || NPCS[0].district, 64),
          createdAtMs: msg.createdAtMs || Date.now() + i,
        };
        normalizedMessages.push(cleanMsg);
        batch.set(doc(db, 'users', uid, 'conversations', msgId), {
          ownerId: uid,
          npcId: cleanMsg.npcId,
          sender: cleanMsg.sender,
          text: cleanMsg.text,
          emotion: cleanMsg.emotion,
          relationshipDelta: cleanMsg.relationshipDelta,
          memoryNote: cleanMsg.memoryNote,
          district: cleanMsg.district,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();

      return {
        profile: baseProfile,
        npcStates: normalizedStates,
        messages: normalizedMessages,
      };
    }

    const rawProfile = userSnap.data();
    const profile: PlayerProfileData = {
      uid,
      displayName: String(rawProfile.displayName || user.displayName || 'Operative'),
      playerLevel: Number(rawProfile.playerLevel || 1),
      xp: Number(rawProfile.xp || 0),
      cityReputation: Number(rawProfile.cityReputation ?? 15),
      interactionCount: Number(rawProfile.interactionCount || 0),
      activeDistrict: String(rawProfile.activeDistrict || NPCS[0].district),
    };

    const npcStates = createDefaultNpcStates(uid);
    const statesQuery = query(collection(db, 'users', uid, 'npcStates'), limit(10));
    const statesSnap = await getDocs(statesQuery);
    statesSnap.forEach((docSnap) => {
      const data = docSnap.data();
      const id = docSnap.id as NpcId;
      if (id in npcStates) {
        npcStates[id] = {
          ownerId: uid,
          npcId: id,
          relationshipScore: Number(data.relationshipScore ?? npcStates[id].relationshipScore),
          emotionalState: String(data.emotionalState || npcStates[id].emotionalState),
          trustTier: String(data.trustTier || computeTrustTier(Number(data.relationshipScore ?? 0))),
          memorySummary: String(data.memorySummary || npcStates[id].memorySummary),
          keyMemories: Array.isArray(data.keyMemories) ? data.keyMemories.map(String) : [],
          interactionCount: Number(data.interactionCount || 0),
          lastTopic: String(data.lastTopic || 'First Contact'),
        };
      }
    });

    const convQuery = query(
      collection(db, 'users', uid, 'conversations'),
      orderBy('createdAt', 'asc'),
      limit(120)
    );
    const convSnap = await getDocs(convQuery);
    const messages: ConversationMessageData[] = [];
    convSnap.forEach((docSnap) => {
      const d = docSnap.data();
      const ts = d.createdAt as Timestamp | undefined;
      messages.push({
        id: docSnap.id,
        ownerId: uid,
        npcId: d.npcId as NpcId,
        sender: d.sender === 'player' ? 'player' : 'npc',
        text: String(d.text || ''),
        emotion: String(d.emotion || 'Neutral'),
        relationshipDelta: Number(d.relationshipDelta || 0),
        memoryNote: String(d.memoryNote || ''),
        district: String(d.district || ''),
        createdAtMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : Date.now(),
      });
    });

    return {
      profile,
      npcStates,
      messages: messages.length > 0 ? messages : createInitialMessages(uid),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }
}

export async function persistProfileUpdate(uid: string, profile: PlayerProfileData): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: clip(profile.displayName || 'Operative', 80),
      playerLevel: clampInt(profile.playerLevel, 1, 100),
      xp: clampInt(profile.xp, 0, 1000000),
      cityReputation: clampInt(profile.cityReputation, -100, 1000),
      interactionCount: clampInt(profile.interactionCount, 0, 100000),
      activeDistrict: clip(profile.activeDistrict || NPCS[0].district, 64),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function persistInteractionTurn(
  uid: string,
  profile: PlayerProfileData,
  npcState: NpcStateData,
  playerMsg: ConversationMessageData,
  npcMsg: ConversationMessageData
): Promise<void> {
  const path = `users/${uid}/npcStates/${npcState.npcId}`;
  try {
    const npcStateRef = doc(db, 'users', uid, 'npcStates', npcState.npcId);
    const existingSnap = await getDoc(npcStateRef);
    const batch = writeBatch(db);

    batch.update(doc(db, 'users', uid), {
      displayName: clip(profile.displayName || 'Operative', 80),
      playerLevel: clampInt(profile.playerLevel, 1, 100),
      xp: clampInt(profile.xp, 0, 1000000),
      cityReputation: clampInt(profile.cityReputation, -100, 1000),
      interactionCount: clampInt(profile.interactionCount, 0, 100000),
      activeDistrict: clip(profile.activeDistrict || NPCS[0].district, 64),
      updatedAt: serverTimestamp(),
    });

    if (existingSnap.exists()) {
      batch.update(npcStateRef, {
        relationshipScore: clampInt(npcState.relationshipScore, -100, 100),
        emotionalState: clip(npcState.emotionalState, 40),
        trustTier: clip(npcState.trustTier, 40),
        memorySummary: clip(npcState.memorySummary, 1500),
        keyMemories: npcState.keyMemories.slice(0, 10).map((m) => clip(m, 240)),
        interactionCount: clampInt(npcState.interactionCount, 0, 10000),
        lastTopic: clip(npcState.lastTopic, 160),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(npcStateRef, {
        ownerId: uid,
        npcId: npcState.npcId,
        relationshipScore: clampInt(npcState.relationshipScore, -100, 100),
        emotionalState: clip(npcState.emotionalState, 40),
        trustTier: clip(npcState.trustTier, 40),
        memorySummary: clip(npcState.memorySummary, 1500),
        keyMemories: npcState.keyMemories.slice(0, 10).map((m) => clip(m, 240)),
        interactionCount: clampInt(npcState.interactionCount, 0, 10000),
        lastTopic: clip(npcState.lastTopic, 160),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'users', uid, 'conversations', playerMsg.id), {
      ownerId: uid,
      npcId: playerMsg.npcId,
      sender: 'player',
      text: clip(playerMsg.text, 4000),
      emotion: clip(playerMsg.emotion || 'Direct', 40),
      relationshipDelta: 0,
      memoryNote: '',
      district: clip(playerMsg.district, 64),
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'users', uid, 'conversations', npcMsg.id), {
      ownerId: uid,
      npcId: npcMsg.npcId,
      sender: 'npc',
      text: clip(npcMsg.text, 4000),
      emotion: clip(npcMsg.emotion || 'Calm', 40),
      relationshipDelta: clampInt(npcMsg.relationshipDelta, -20, 20),
      memoryNote: clip(npcMsg.memoryNote || '', 300),
      district: clip(npcMsg.district, 64),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function resetNpcCloudMemory(
  uid: string,
  npcId: NpcId,
  messageIdsToDelete: string[]
): Promise<NpcStateData> {
  const defaults = createDefaultNpcStates(uid)[npcId];
  const path = `users/${uid}/npcStates/${npcId}`;
  try {
    const npcRef = doc(db, 'users', uid, 'npcStates', npcId);
    const snap = await getDoc(npcRef);
    if (snap.exists()) {
      await updateDoc(npcRef, {
        relationshipScore: defaults.relationshipScore,
        emotionalState: defaults.emotionalState,
        trustTier: defaults.trustTier,
        memorySummary: defaults.memorySummary,
        keyMemories: [],
        interactionCount: 0,
        lastTopic: 'First Contact',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(npcRef, {
        ...defaults,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Delete stored conversation docs for this NPC in small batches
    for (const msgId of messageIdsToDelete.slice(0, 60)) {
      await deleteDoc(doc(db, 'users', uid, 'conversations', msgId));
    }

    return defaults;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
