import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  AudioLines,
  Check,
  Compass,
  Edit3,
  Loader2,
  MapPin,
  MessageSquare,
  Mic,
  Send,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CityMapPanel } from './components/CityMapPanel';
import { DossierSidebar, type DossierTab } from './components/DossierSidebar';
import { NpcAvatar } from './components/NpcAvatar';
import {
  createDefaultNpcStates,
  createDefaultPlayerProfile,
  createInitialMessages,
  loadOrInitializeCloudState,
  persistInteractionTurn,
  persistProfileUpdate,
  resetNpcCloudMemory,
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
  type LoadedSimulationData,
} from './lib/firebase';
import { playUiTone } from './lib/sound';
import {
  CITY_SKYLINE_URL,
  NPCS,
  NPC_MAP,
  computeLevelFromXp,
  computeTrustTier,
  type ConversationMessageData,
  type NpcId,
  type NpcStateData,
  type PlayerProfileData,
} from './shared/npcs';

const DEMO_STORAGE_KEY = 'neocity_demo_state_v1';

type MainStageView = 'dialogue' | 'map';
type MobileSection = 'characters' | 'dialogue' | 'map' | 'dossier';

function loadDemoState(): LoadedSimulationData {
  const fallbackProfile = createDefaultPlayerProfile('demo', 'Operative');
  const fallbackStates = createDefaultNpcStates('demo');
  const fallbackMessages = createInitialMessages('demo');

  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw || raw.length > 500_000) {
      return { profile: fallbackProfile, npcStates: fallbackStates, messages: fallbackMessages };
    }
    const parsed = JSON.parse(raw) as Partial<LoadedSimulationData>;
    if (!parsed || typeof parsed !== 'object' || !parsed.profile || !parsed.npcStates || !Array.isArray(parsed.messages)) {
      return { profile: fallbackProfile, npcStates: fallbackStates, messages: fallbackMessages };
    }

    const safeXp = Math.max(0, Math.min(1_000_000, Math.round(Number(parsed.profile.xp) || 0)));
    const safeProfile: PlayerProfileData = {
      uid: 'demo',
      displayName: String(parsed.profile.displayName || 'Operative').trim().slice(0, 80) || 'Operative',
      xp: safeXp,
      playerLevel: computeLevelFromXp(safeXp),
      cityReputation: Math.max(-100, Math.min(1000, Math.round(Number(parsed.profile.cityReputation ?? 15)))),
      interactionCount: Math.max(0, Math.min(100_000, Math.round(Number(parsed.profile.interactionCount) || 0))),
      activeDistrict: String(parsed.profile.activeDistrict || NPCS[0].district).slice(0, 64),
    };

    for (const npc of NPCS) {
      const candidate = parsed.npcStates[npc.id];
      if (candidate && typeof candidate === 'object') {
        const score = Math.max(-100, Math.min(100, Math.round(Number(candidate.relationshipScore ?? npc.initialScore))));
        fallbackStates[npc.id] = {
          ownerId: 'demo',
          npcId: npc.id,
          relationshipScore: score,
          emotionalState: String(candidate.emotionalState || npc.initialEmotion).slice(0, 40),
          trustTier: computeTrustTier(score),
          memorySummary: String(candidate.memorySummary || fallbackStates[npc.id].memorySummary).slice(0, 1500),
          keyMemories: Array.isArray(candidate.keyMemories)
            ? candidate.keyMemories.filter((m): m is string => typeof m === 'string').slice(0, 10).map((m) => m.slice(0, 240))
            : [],
          interactionCount: Math.max(0, Math.min(10_000, Math.round(Number(candidate.interactionCount) || 0))),
          lastTopic: String(candidate.lastTopic || 'First Contact').slice(0, 160),
        };
      }
    }

    const validMessages = parsed.messages
      .filter(
        (m): m is ConversationMessageData =>
          Boolean(m) &&
          typeof m.id === 'string' &&
          typeof m.npcId === 'string' &&
          m.npcId in NPC_MAP &&
          (m.sender === 'player' || m.sender === 'npc') &&
          typeof m.text === 'string' &&
          m.text.trim().length > 0
      )
      .slice(-120)
      .map((m) => ({
        ...m,
        ownerId: 'demo',
        text: m.text.slice(0, 4000),
        emotion: String(m.emotion || 'Neutral').slice(0, 40),
        relationshipDelta: Math.max(-20, Math.min(20, Math.round(Number(m.relationshipDelta) || 0))),
        memoryNote: String(m.memoryNote || '').slice(0, 300),
        district: String(m.district || NPC_MAP[m.npcId].district).slice(0, 64),
        createdAtMs: Number.isFinite(Number(m.createdAtMs)) ? Number(m.createdAtMs) : Date.now(),
      }));

    return {
      profile: safeProfile,
      npcStates: fallbackStates,
      messages: validMessages.length > 0 ? validMessages : fallbackMessages,
    };
  } catch {
    return { profile: fallbackProfile, npcStates: fallbackStates, messages: fallbackMessages };
  }
}

function getReputationLabel(rep: number): string {
  if (rep >= 80) return 'City Luminary';
  if (rep >= 40) return 'Respected Ally';
  if (rep >= 10) return 'Recognized Citizen';
  if (rep >= -10) return 'Unaligned';
  return 'Suspect';
}

function formatTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncingCloud, setSyncingCloud] = useState(false);

  const initialDemo = useMemo(() => loadDemoState(), []);
  const [profile, setProfile] = useState<PlayerProfileData>(initialDemo.profile);
  const [npcStates, setNpcStates] = useState<Record<NpcId, NpcStateData>>(initialDemo.npcStates);
  const [messages, setMessages] = useState<ConversationMessageData[]>(initialDemo.messages);

  const [activeNpcId, setActiveNpcId] = useState<NpcId>('arjun');
  const [mainView, setMainView] = useState<MainStageView>('dialogue');
  const [dossierTab, setDossierTab] = useState<DossierTab>('memory');
  const [mobileSection, setMobileSection] = useState<MobileSection>('dialogue');

  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [authErrorMsg, setAuthErrorMsg] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [autoVoice, setAutoVoice] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [loadingVoiceId, setLoadingVoiceId] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(initialDemo.profile.displayName);

  const [suggestedPromptsByNpc, setSuggestedPromptsByNpc] = useState<Record<NpcId, string[]>>(() => {
    const map = {} as Record<NpcId, string[]>;
    for (const npc of NPCS) {
      map[npc.id] = npc.starterPrompts;
    }
    return map;
  });

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCacheRef = useRef<Record<string, string>>({});
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const latestLocalDataRef = useRef<LoadedSimulationData>({
    profile,
    npcStates,
    messages,
  });

  useEffect(() => {
    latestLocalDataRef.current = { profile, npcStates, messages };
  }, [profile, npcStates, messages]);

  // Persist Demo Mode state locally whenever unauthenticated
  useEffect(() => {
    if (!authReady || user) return;
    try {
      localStorage.setItem(
        DEMO_STORAGE_KEY,
        JSON.stringify({
          profile,
          npcStates,
          messages: messages.slice(-100),
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [authReady, user, profile, npcStates, messages]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsubscribe = subscribeAuth(async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      if (firebaseUser) {
        setSyncingCloud(true);
        setAuthErrorMsg(null);
        try {
          const seedData =
            latestLocalDataRef.current.profile.interactionCount > 0
              ? latestLocalDataRef.current
              : undefined;
          const loaded = await loadOrInitializeCloudState(firebaseUser, seedData);
          setProfile(loaded.profile);
          setNameDraft(loaded.profile.displayName);
          setNpcStates(loaded.npcStates);
          setMessages(loaded.messages);
        } catch (err) {
          setAuthErrorMsg(err instanceof Error ? err.message : 'Unable to sync cloud profile.');
        } finally {
          setSyncingCloud(false);
        }
      } else {
        const restoredDemo = loadDemoState();
        setProfile(restoredDemo.profile);
        setNameDraft(restoredDemo.profile.displayName);
        setNpcStates(restoredDemo.npcStates);
        setMessages(restoredDemo.messages);
      }
    });

    return unsubscribe;
  }, []);

  const activeNpc = NPC_MAP[activeNpcId];
  const activeNpcState = npcStates[activeNpcId];
  const activeConversation = useMemo(
    () => messages.filter((m) => m.npcId === activeNpcId),
    [messages, activeNpcId]
  );

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation.length, activeNpcId, isSending]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  function stopCurrentSpeech() {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setSpeakingMessageId(null);
  }

  async function speakNpcMessage(
    messageId: string,
    npcId: NpcId,
    text: string,
    emotionalState: string
  ) {
    if (speakingMessageId === messageId) {
      stopCurrentSpeech();
      return;
    }

    stopCurrentSpeech();
    setLoadingVoiceId(messageId);
    setErrorMsg(null);

    try {
      let dataUrl = audioCacheRef.current[messageId];
      if (!dataUrl) {
        const res = await fetch('/api/npc/speak', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ npcId, text, emotionalState }),
        });
        const payload = (await res.json()) as {
          audioBase64?: string;
          mimeType?: string;
          error?: string;
        };
        if (!res.ok || !payload.audioBase64) {
          throw new Error(payload.error || 'Could not synthesize NPC voice.');
        }
        dataUrl = `data:${payload.mimeType || 'audio/wav'};base64,${payload.audioBase64}`;
        const cacheKeys = Object.keys(audioCacheRef.current);
        if (cacheKeys.length >= 30) {
          delete audioCacheRef.current[cacheKeys[0]];
        }
        audioCacheRef.current[messageId] = dataUrl;
      }

      const audio = new Audio(dataUrl);
      audioRef.current = audio;
      setSpeakingMessageId(messageId);
      audio.onended = () => {
        if (audioRef.current === audio) {
          audioRef.current = null;
        }
        setSpeakingMessageId(null);
      };
      audio.onerror = () => {
        setSpeakingMessageId(null);
      };
      await audio.play();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to play NPC voice.');
      setSpeakingMessageId(null);
    } finally {
      setLoadingVoiceId(null);
    }
  }

  async function toggleVoiceRecording() {
    if (isTranscribing || isSending) return;

    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Microphone recording is not supported in this browser.');
      return;
    }

    setErrorMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        if (blob.size < 250) {
          return;
        }

        setIsTranscribing(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const result = typeof reader.result === 'string' ? reader.result : '';
              const parts = result.split(',');
              resolve(parts[1] || '');
            };
            reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
            reader.readAsDataURL(blob);
          });

          const res = await fetch('/api/npc/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64: base64, mimeType }),
          });
          const payload = (await res.json()) as { text?: string; error?: string };
          if (!res.ok || !payload.text) {
            throw new Error(payload.error || 'Could not transcribe voice recording.');
          }

          if (autoVoice) {
            void sendDialogueMessage(payload.text);
          } else {
            setInputText((prev) => (prev ? `${prev} ${payload.text}` : payload.text || ''));
          }
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Voice transcription failed.');
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start();
      setIsRecording(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Microphone access unavailable: ${err.message}`
          : 'Microphone access was denied.'
      );
      setIsRecording(false);
    }
  }

  const xpIntoLevel = profile.xp % 100;

  async function handleSelectNpc(npcId: NpcId, switchToDialogue = true) {
    playUiTone('select', muted);
    setActiveNpcId(npcId);
    setErrorMsg(null);
    const targetDistrict = NPC_MAP[npcId].district;
    const updatedProfile = { ...profile, activeDistrict: targetDistrict };
    setProfile(updatedProfile);

    if (switchToDialogue) {
      setMainView('dialogue');
      setMobileSection('dialogue');
    }

    if (user) {
      try {
        await persistProfileUpdate(user.uid, updatedProfile);
      } catch {
        // Non-blocking district travel update
      }
    }
  }

  async function handleSaveName() {
    const trimmed = nameDraft.trim().slice(0, 60);
    if (!trimmed) {
      setEditingName(false);
      setNameDraft(profile.displayName);
      return;
    }
    const updated = { ...profile, displayName: trimmed };
    setProfile(updated);
    setEditingName(false);
    if (user) {
      await persistProfileUpdate(user.uid, updated);
    }
  }

  async function handleAuthAction() {
    setAuthErrorMsg(null);
    try {
      if (user) {
        await signOutUser();
      } else {
        await signInWithGoogle();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication request was cancelled.';
      setAuthErrorMsg(msg);
    }
  }

  async function handleResetNpcMemory(npcId: NpcId) {
    const uid = user ? user.uid : 'demo';
    const npc = NPC_MAP[npcId];
    const messageIdsToDelete = messages
      .filter((m) => m.npcId === npcId)
      .map((m) => m.id);

    const freshNpcState = user
      ? await resetNpcCloudMemory(user.uid, npcId, messageIdsToDelete)
      : createDefaultNpcStates('demo')[npcId];

    const greetingMsg: ConversationMessageData = {
      id: `init_${npcId}_${Date.now()}`,
      ownerId: uid,
      npcId,
      sender: 'npc',
      text: npc.initialGreeting,
      emotion: npc.initialEmotion,
      relationshipDelta: 0,
      memoryNote: '',
      district: npc.district,
      createdAtMs: Date.now(),
    };

    setNpcStates((prev) => ({
      ...prev,
      [npcId]: freshNpcState,
    }));
    setMessages((prev) => [...prev.filter((m) => m.npcId !== npcId), greetingMsg]);
    setSuggestedPromptsByNpc((prev) => ({
      ...prev,
      [npcId]: npc.starterPrompts,
    }));
  }

  async function sendDialogueMessage(rawMessage: string) {
    const trimmed = rawMessage.trim();
    if (!trimmed || isSending) return;

    setIsSending(true);
    setErrorMsg(null);
    setInputText('');
    playUiTone('send', muted);

    const ownerId = user ? user.uid : 'demo';
    const now = Date.now();
    const playerMsg: ConversationMessageData = {
      id: `msg_p_${now}`,
      ownerId,
      npcId: activeNpcId,
      sender: 'player',
      text: trimmed.slice(0, 1500),
      emotion: 'Direct',
      relationshipDelta: 0,
      memoryNote: '',
      district: activeNpc.district,
      createdAtMs: now,
    };

    setMessages((prev) => [...prev, playerMsg]);

    try {
      const recentHistory = activeConversation.slice(-10).map((m) => ({
        sender: m.sender,
        text: m.text,
        emotion: m.emotion,
      }));

      const otherNpcMemories = NPCS.filter((n) => n.id !== activeNpcId).map((n) => ({
        name: n.name,
        trustTier: npcStates[n.id].trustTier,
        relationshipScore: npcStates[n.id].relationshipScore,
        lastTopic: npcStates[n.id].lastTopic,
      }));

      const res = await fetch('/api/npc/interact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          npcId: activeNpcId,
          message: trimmed,
          playerName: profile.displayName,
          playerLevel: profile.playerLevel,
          cityReputation: profile.cityReputation,
          activeDistrict: activeNpc.district,
          npcState: activeNpcState,
          recentHistory,
          otherNpcMemories,
        }),
      });

      const payload = (await res.json()) as {
        error?: string;
        reply?: string;
        emotionalState?: string;
        relationshipDelta?: number;
        nextRelationshipScore?: number;
        nextTrustTier?: string;
        reputationDelta?: number;
        xpAwarded?: number;
        newMemoryFact?: string;
        updatedMemorySummary?: string;
        topicTag?: string;
        suggestedPrompts?: string[];
      };

      if (!res.ok || !payload.reply) {
        throw new Error(payload.error || 'Failed to reach NeoCity dialogue engine.');
      }

      const relDelta = Number(payload.relationshipDelta || 0);
      const nextScore =
        typeof payload.nextRelationshipScore === 'number'
          ? payload.nextRelationshipScore
          : Math.max(-100, Math.min(100, activeNpcState.relationshipScore + relDelta));
      const nextTrust = payload.nextTrustTier || computeTrustTier(nextScore);
      const nextEmotion = payload.emotionalState || activeNpcState.emotionalState;
      const newMemory = (payload.newMemoryFact || '').trim();

      const updatedMemories = newMemory
        ? [newMemory, ...activeNpcState.keyMemories.filter((m) => m !== newMemory)].slice(0, 10)
        : activeNpcState.keyMemories;

      const updatedNpcState: NpcStateData = {
        ownerId,
        npcId: activeNpcId,
        relationshipScore: nextScore,
        emotionalState: nextEmotion,
        trustTier: nextTrust,
        memorySummary: payload.updatedMemorySummary || activeNpcState.memorySummary,
        keyMemories: updatedMemories,
        interactionCount: activeNpcState.interactionCount + 1,
        lastTopic: payload.topicTag || activeNpcState.lastTopic,
      };

      const nextXp = profile.xp + Number(payload.xpAwarded || 20);
      const updatedProfile: PlayerProfileData = {
        ...profile,
        xp: nextXp,
        playerLevel: computeLevelFromXp(nextXp),
        cityReputation: Math.max(
          -100,
          Math.min(1000, profile.cityReputation + Number(payload.reputationDelta || 0))
        ),
        interactionCount: profile.interactionCount + 1,
        activeDistrict: activeNpc.district,
      };

      const npcMsg: ConversationMessageData = {
        id: `msg_n_${Date.now()}`,
        ownerId,
        npcId: activeNpcId,
        sender: 'npc',
        text: payload.reply,
        emotion: nextEmotion,
        relationshipDelta: relDelta,
        memoryNote: newMemory,
        district: activeNpc.district,
        createdAtMs: Date.now(),
      };

      setNpcStates((prev) => ({ ...prev, [activeNpcId]: updatedNpcState }));
      setProfile(updatedProfile);
      setMessages((prev) => [...prev, npcMsg]);

      if (Array.isArray(payload.suggestedPrompts) && payload.suggestedPrompts.length > 0) {
        setSuggestedPromptsByNpc((prev) => ({
          ...prev,
          [activeNpcId]: payload.suggestedPrompts as string[],
        }));
      }

      if (relDelta > 0) {
        playUiTone('trustUp', muted);
      } else if (relDelta < 0) {
        playUiTone('trustDown', muted);
      } else {
        playUiTone('receive', muted);
      }

      if (user) {
        await persistInteractionTurn(user.uid, updatedProfile, updatedNpcState, playerMsg, npcMsg);
      }

      if (autoVoice) {
        void speakNpcMessage(npcMsg.id, activeNpcId, npcMsg.text, nextEmotion);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete NPC interaction.';
      setErrorMsg(msg);
      // Roll back optimistic player message so user can retry cleanly
      setMessages((prev) => prev.filter((m) => m.id !== playerMsg.id));
      setInputText(trimmed);
    } finally {
      setIsSending(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void sendDialogueMessage(inputText);
  }

  const activeSuggestions = suggestedPromptsByNpc[activeNpcId] || activeNpc.starterPrompts;

  return (
    <div className="relative min-h-screen flex flex-col bg-[#070B14] text-slate-100 overflow-x-hidden">
      {/* Animated NeoCity skyline background */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <img
          src={CITY_SKYLINE_URL}
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover opacity-20 animate-city-drift"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#070B14]/85 via-[#070B14]/82 to-[#070B14]" />
        <div className="absolute inset-x-0 h-32 bg-gradient-to-b from-transparent via-blue-500/[0.03] to-transparent animate-scanline" />
      </div>

      {/* Top Bar: Strict 3-Zone Contract */}
      <header className="relative z-20 border-b border-slate-800/80 bg-[#080D1A]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-4 sm:px-6 py-3.5">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setMainView('dialogue');
            }}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            NeoCity AI
          </a>

          {/* Zone 2: Concise single-line nav links */}
          <nav
            aria-label="Primary simulation views"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300"
          >
            <button
              type="button"
              onClick={() => setMainView('dialogue')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                mainView === 'dialogue' ? 'text-blue-400 underline underline-offset-8 decoration-2' : ''
              }`}
            >
              Dialogue
            </button>
            <button
              type="button"
              onClick={() => setMainView('map')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                mainView === 'map' ? 'text-blue-400 underline underline-offset-8 decoration-2' : ''
              }`}
            >
              City Map
            </button>
            <button
              type="button"
              onClick={() => setDossierTab('memory')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                dossierTab === 'memory' ? 'text-purple-300 underline underline-offset-8 decoration-2' : ''
              }`}
            >
              Memory Dossier
            </button>
            <button
              type="button"
              onClick={() => setDossierTab('citylog')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                dossierTab === 'citylog' ? 'text-purple-300 underline underline-offset-8 decoration-2' : ''
              }`}
            >
              City Log
            </button>
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => void handleAuthAction()}
              disabled={syncingCloud}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
            >
              {syncingCloud ? 'Syncing...' : user ? 'Sign Out' : 'Sign In'}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Bar (compact, below header) */}
      <div className="relative z-20 flex lg:hidden border-b border-slate-800/80 bg-[#0A101E]/95 px-2 py-1.5 gap-1">
        {(
          [
            { id: 'characters', label: 'Citizens' },
            { id: 'dialogue', label: 'Dialogue' },
            { id: 'map', label: 'City Map' },
            { id: 'dossier', label: 'Memory' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setMobileSection(tab.id);
              if (tab.id === 'map') setMainView('map');
              if (tab.id === 'dialogue') setMainView('dialogue');
            }}
            className={`flex-1 rounded-lg py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              mobileSection === tab.id
                ? 'bg-blue-600/25 text-blue-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {authErrorMsg && (
        <div className="relative z-20 mx-auto mt-3 w-full max-w-[1440px] px-4 sm:px-6">
          <div className="flex items-center justify-between gap-4 rounded-lg border border-amber-800/70 bg-amber-950/40 px-4 py-2.5 text-xs text-amber-200">
            <span>{authErrorMsg}</span>
            <button
              type="button"
              onClick={() => setAuthErrorMsg(null)}
              className="text-amber-300 underline hover:text-white shrink-0"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main 3-Column Living City Workspace */}
      <main className="relative z-10 mx-auto flex-1 w-full max-w-[1440px] px-4 sm:px-6 py-5">
        <div className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)_340px] gap-5 items-start">
          {/* LEFT COLUMN: Player Profile HUD + 5 Intelligent NPCs */}
          <div
            className={`space-y-5 ${
              mobileSection === 'characters' ? 'block' : 'hidden lg:block'
            }`}
          >
            {/* Player Profile & City Progression Card */}
            <section
              aria-label="Player Profile and City Reputation"
              className="rounded-xl border border-slate-800/90 bg-[#0B1120]/95 p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  {editingName ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={nameDraft}
                        onChange={(e) => setNameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleSaveName();
                        }}
                        maxLength={60}
                        aria-label="Operative display name"
                        className="w-full rounded-md border border-blue-500/60 bg-slate-900 px-2.5 py-1 text-sm text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveName()}
                        aria-label="Save operative name"
                        className="rounded-md bg-blue-600 p-1.5 text-white hover:bg-blue-500"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <h2 className="truncate font-display text-base font-semibold text-white">
                        {profile.displayName}
                      </h2>
                      <button
                        type="button"
                        onClick={() => {
                          setNameDraft(profile.displayName);
                          setEditingName(true);
                        }}
                        aria-label="Edit operative name"
                        className="text-slate-400 hover:text-blue-300 transition-colors"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                  <p className="mt-0.5 text-xs text-slate-400 truncate">
                    {user ? `Cloud Sync · ${user.email || 'Google Account'}` : 'Demo Mode · Saved Locally'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? 'Unmute interface sound' : 'Mute interface sound'}
                  className="rounded-lg border border-slate-800 bg-slate-900/70 p-2 text-slate-400 hover:text-white transition-colors"
                >
                  {muted ? (
                    <VolumeX className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>

              {/* XP & Level Bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">
                    Level <span className="font-mono text-blue-300">{profile.playerLevel}</span>
                  </span>
                  <span className="font-mono text-slate-400">{xpIntoLevel}/100 XP</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-blue-500 to-purple-500 transition-all duration-300"
                    style={{ width: `${xpIntoLevel}%` }}
                  />
                </div>
              </div>

              {/* Key City Metrics */}
              <div className="grid grid-cols-2 gap-3 border-t border-slate-800/80 pt-3.5">
                <div>
                  <div className="text-[11px] text-slate-400">City Reputation</div>
                  <div className="mt-0.5 font-mono text-base font-semibold text-sky-300">
                    {profile.cityReputation >= 0 ? `+${profile.cityReputation}` : profile.cityReputation}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {getReputationLabel(profile.cityReputation)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Interactions</div>
                  <div className="mt-0.5 font-mono text-base font-semibold text-purple-300">
                    {profile.interactionCount}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {activeNpc.districtCode} Active
                  </div>
                </div>
              </div>
            </section>

            {/* 5 Intelligent NPCs Selection Panel */}
            <section
              aria-label="NeoCity Citizens"
              className="rounded-xl border border-slate-800/90 bg-[#0B1120]/95 overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3">
                <h2 className="text-sm font-semibold text-white">NeoCity Contacts</h2>
                <span className="font-mono text-xs text-slate-400">{NPCS.length} Active</span>
              </div>
              <div className="divide-y divide-slate-800/70">
                {NPCS.map((npc) => {
                  const st = npcStates[npc.id];
                  const isActive = npc.id === activeNpcId;
                  const pct = Math.max(0, Math.min(100, ((st.relationshipScore + 100) / 200) * 100));
                  return (
                    <button
                      key={npc.id}
                      type="button"
                      onClick={() => void handleSelectNpc(npc.id, true)}
                      className={`w-full flex items-center gap-3 px-4 py-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-blue-400 ${
                        isActive
                          ? 'bg-blue-950/35'
                          : 'hover:bg-slate-900/60'
                      }`}
                    >
                      <NpcAvatar npc={npc} size="md" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-white">
                            {npc.name}
                          </span>
                          <span className="font-mono text-xs text-blue-300 shrink-0">
                            {st.relationshipScore >= 0 ? `+${st.relationshipScore}` : st.relationshipScore}
                          </span>
                        </div>
                        <div className="truncate text-xs text-slate-400">
                          {npc.occupation}
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                          <span className="truncate">
                            {st.emotionalState} · {st.trustTier}
                          </span>
                        </div>
                        <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-blue-500 to-purple-500 transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* CENTER COLUMN: Dialogue Stage or Interactive NeoCity District Map */}
          <div
            className={`min-w-0 ${
              mobileSection === 'dialogue' || mobileSection === 'map' ? 'block' : 'hidden lg:block'
            }`}
          >
            {mainView === 'map' ? (
              <CityMapPanel
                activeNpcId={activeNpcId}
                npcStates={npcStates}
                onSelectNpc={(id) => void handleSelectNpc(id, true)}
                onEnterDialogue={() => {
                  setMainView('dialogue');
                  setMobileSection('dialogue');
                }}
              />
            ) : (
              <section
                aria-label={`Dialogue with ${activeNpc.name}`}
                className="flex flex-col h-[calc(100vh-148px)] min-h-[560px] max-h-[780px] rounded-xl border border-slate-800/90 bg-[#0B1120]/95 overflow-hidden"
              >
                {/* Active NPC Stage Header */}
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 bg-[#090F1D] px-5 py-3.5">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <NpcAvatar npc={activeNpc} size="md" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h1 className="font-display text-lg font-semibold text-white truncate">
                          {activeNpc.name}
                        </h1>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                        <span className="truncate">{activeNpc.title}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-slate-300">
                          <MapPin className="h-3 w-3 text-blue-400" aria-hidden="true" />
                          {activeNpc.district}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <div className="text-xs font-medium text-slate-200">
                        {activeNpcState.emotionalState} · {activeNpcState.trustTier}
                      </div>
                      <div className="font-mono text-xs text-blue-300">
                        Relationship{' '}
                        {activeNpcState.relationshipScore >= 0
                          ? `+${activeNpcState.relationshipScore}`
                          : activeNpcState.relationshipScore}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const next = !autoVoice;
                        setAutoVoice(next);
                        if (!next) stopCurrentSpeech();
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        autoVoice
                          ? 'border-purple-500/70 bg-purple-600/20 text-purple-200'
                          : 'border-slate-700/80 bg-slate-900/70 text-slate-300 hover:border-purple-500/40 hover:text-white'
                      }`}
                    >
                      <AudioLines className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{autoVoice ? 'Voice On' : 'Auto-Voice'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMainView('map')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/70 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-blue-500/50 hover:text-white whitespace-nowrap shrink-0"
                    >
                      <Compass className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
                      <span>City Map</span>
                    </button>
                  </div>
                </div>

                {/* Conversation Thread */}
                <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
                  {activeConversation.map((msg) => {
                    const isPlayer = msg.sender === 'player';
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isPlayer ? 'items-end' : 'items-start'}`}
                      >
                        <div className="mb-1 flex items-center gap-2 text-[11px] text-slate-400">
                          <span className="font-medium text-slate-300">
                            {isPlayer ? profile.displayName : activeNpc.name}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{msg.emotion}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{formatTime(msg.createdAtMs)}</span>
                        </div>

                        <div
                          className={`max-w-[88%] sm:max-w-[78%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                            isPlayer
                              ? 'bg-blue-600/20 border border-blue-500/35 text-slate-100'
                              : 'bg-slate-900/85 border border-slate-800 text-slate-200'
                          }`}
                        >
                          <p className="whitespace-pre-wrap">{msg.text}</p>
                        </div>

                        {!isPlayer && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                            <button
                              type="button"
                              onClick={() =>
                                void speakNpcMessage(msg.id, msg.npcId, msg.text, msg.emotion)
                              }
                              disabled={loadingVoiceId === msg.id}
                              className="inline-flex items-center gap-1 text-slate-400 hover:text-blue-300 transition-colors disabled:opacity-50"
                            >
                              {loadingVoiceId === msg.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                              ) : speakingMessageId === msg.id ? (
                                <Square className="h-3 w-3 text-purple-300" aria-hidden="true" />
                              ) : (
                                <Volume2 className="h-3 w-3" aria-hidden="true" />
                              )}
                              <span>
                                {loadingVoiceId === msg.id
                                  ? 'Synthesizing...'
                                  : speakingMessageId === msg.id
                                    ? 'Stop Voice'
                                    : 'Listen'}
                              </span>
                            </button>

                            {msg.relationshipDelta !== 0 && (
                              <span
                                className={`font-mono ${
                                  msg.relationshipDelta > 0 ? 'text-sky-300' : 'text-amber-300'
                                }`}
                              >
                                {msg.relationshipDelta > 0
                                  ? `+${msg.relationshipDelta} Relationship`
                                  : `${msg.relationshipDelta} Relationship`}
                              </span>
                            )}
                            {msg.memoryNote && (
                              <span className="text-purple-300">
                                Memory saved: {msg.memoryNote}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {isSending && (
                    <div className="flex items-center gap-2.5 text-xs text-slate-400">
                      <Loader2 className="h-4 w-4 animate-spin text-blue-400" aria-hidden="true" />
                      <span>{activeNpc.name} is thinking and recalling prior context...</span>
                    </div>
                  )}

                  <div ref={chatEndRef} />
                </div>

                {/* Error Alert Banner */}
                {errorMsg && (
                  <div className="mx-5 mb-2 flex items-center justify-between gap-3 rounded-lg border border-red-800/70 bg-red-950/40 px-3.5 py-2 text-xs text-red-200">
                    <span>{errorMsg}</span>
                    <button
                      type="button"
                      onClick={() => setErrorMsg(null)}
                      className="text-red-300 underline hover:text-white shrink-0"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                {/* Contextual Dialogue Prompts + Natural Language Composer */}
                <div className="border-t border-slate-800/80 bg-[#090F1D] px-5 py-3.5 space-y-3">
                  <div className="flex flex-wrap gap-2">
                    {activeSuggestions.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        disabled={isSending}
                        onClick={() => void sendDialogueMessage(prompt)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/70 px-3 py-1.5 text-xs text-slate-300 transition-colors hover:border-blue-500/50 hover:text-white disabled:opacity-50 text-left"
                      >
                        <MessageSquare className="h-3 w-3 text-purple-400 shrink-0" aria-hidden="true" />
                        <span>{prompt}</span>
                      </button>
                    ))}
                  </div>

                  <form onSubmit={handleFormSubmit} className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => void toggleVoiceRecording()}
                      disabled={isSending || isTranscribing}
                      aria-label={isRecording ? 'Stop voice recording' : 'Record voice message'}
                      title={
                        isRecording
                          ? 'Stop recording'
                          : autoVoice
                            ? 'Speak to send automatically'
                            : 'Speak to transcribe'
                      }
                      className={`inline-flex items-center justify-center rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 ${
                        isRecording
                          ? 'border-red-500/80 bg-red-600/25 text-red-200 hover:bg-red-600/35'
                          : 'border-slate-700/90 bg-slate-900/80 text-slate-300 hover:border-purple-500/60 hover:text-white'
                      } disabled:opacity-50`}
                    >
                      {isTranscribing ? (
                        <Loader2 className="h-4 w-4 animate-spin text-purple-300" aria-hidden="true" />
                      ) : isRecording ? (
                        <Square className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Mic className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                    <input
                      type="text"
                      value={inputText}
                      onChange={(e) => setInputText(e.target.value)}
                      placeholder={
                        isRecording
                          ? 'Listening to your voice... click Stop when finished'
                          : isTranscribing
                            ? 'Transcribing speech...'
                            : `Speak naturally with ${activeNpc.name}...`
                      }
                      maxLength={1500}
                      disabled={isSending || isRecording || isTranscribing}
                      aria-label={`Message to ${activeNpc.name}`}
                      className="flex-1 rounded-lg border border-slate-700/90 bg-slate-950/90 px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none disabled:opacity-60"
                    />
                    <button
                      type="submit"
                      disabled={isSending || isRecording || isTranscribing || !inputText.trim()}
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
                    >
                      <Send className="h-4 w-4" aria-hidden="true" />
                      <span>Send</span>
                    </button>
                  </form>
                </div>
              </section>
            )}
          </div>

          {/* RIGHT COLUMN: Memory, Knowledge Boundaries & City Activity Log */}
          <div
            className={`${
              mobileSection === 'dossier' ? 'block' : 'hidden lg:block'
            } lg:h-[calc(100vh-148px)] lg:min-h-[560px] lg:max-h-[780px] flex flex-col`}
          >
            <DossierSidebar
              activeNpc={activeNpc}
              npcState={activeNpcState}
              allMessages={messages}
              activeTab={dossierTab}
              onTabChange={setDossierTab}
              onResetNpcMemory={(id) => void handleResetNpcMemory(id)}
              onSelectNpcFromLog={(id) => void handleSelectNpc(id, true)}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
