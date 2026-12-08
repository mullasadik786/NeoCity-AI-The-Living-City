import { useState } from 'react';
import { BookOpen, Brain, Clock, Download, RotateCcw, ShieldAlert } from 'lucide-react';
import {
  NPC_MAP,
  type ConversationMessageData,
  type NpcId,
  type NpcProfile,
  type NpcStateData,
} from '../shared/npcs';

export type DossierTab = 'memory' | 'dossier' | 'citylog';

interface DossierSidebarProps {
  activeNpc: NpcProfile;
  npcState: NpcStateData;
  allMessages: ConversationMessageData[];
  activeTab: DossierTab;
  onTabChange: (tab: DossierTab) => void;
  onResetNpcMemory: (npcId: NpcId) => void;
  onSelectNpcFromLog: (npcId: NpcId) => void;
}

export function DossierSidebar({
  activeNpc,
  npcState,
  allMessages,
  activeTab,
  onTabChange,
  onResetNpcMemory,
  onSelectNpcFromLog,
}: DossierSidebarProps) {
  const [confirmReset, setConfirmReset] = useState(false);

  const normalizedProgress = Math.max(0, Math.min(100, ((npcState.relationshipScore + 100) / 200) * 100));
  const recentCityEvents = [...allMessages]
    .filter((m) => m.sender === 'npc' && m.id && !m.id.startsWith('init_'))
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, 20);

  return (
    <aside
      aria-label="NPC Memory and Dossier"
      className="flex h-full flex-col rounded-xl border border-slate-800/90 bg-[#0B1120]/95 overflow-hidden"
    >
      {/* Segmented control tabs */}
      <div className="flex items-center gap-1 border-b border-slate-800/80 bg-[#080D1A] p-1.5">
        <button
          type="button"
          onClick={() => onTabChange('memory')}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'memory'
              ? 'bg-blue-600/20 text-blue-300 ring-1 ring-blue-500/40'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Brain className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Memory</span>
        </button>
        <button
          type="button"
          onClick={() => onTabChange('dossier')}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'dossier'
              ? 'bg-purple-600/20 text-purple-300 ring-1 ring-purple-500/40'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Dossier</span>
        </button>
        <button
          type="button"
          onClick={() => onTabChange('citylog')}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'citylog'
              ? 'bg-sky-600/20 text-sky-300 ring-1 ring-sky-500/40'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>City Log</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        {activeTab === 'memory' && (
          <>
            <div className="space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-white">Relationship Standing</h3>
                <span className="font-mono text-sm font-semibold text-blue-300">
                  {npcState.relationshipScore >= 0
                    ? `+${npcState.relationshipScore}`
                    : npcState.relationshipScore}{' '}
                  / 100
                </span>
              </div>

              <div
                role="progressbar"
                aria-valuenow={npcState.relationshipScore}
                aria-valuemin={-100}
                aria-valuemax={100}
                aria-label="NPC relationship score"
                className="h-2 w-full overflow-hidden rounded-full bg-slate-800"
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-500 to-purple-500 transition-all duration-300"
                  style={{ width: `${normalizedProgress}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                <span className="text-slate-200 font-medium">{npcState.trustTier}</span>
                <span aria-hidden="true">·</span>
                <span>Mood: {npcState.emotionalState}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{npcState.interactionCount} exchanges</span>
              </div>
            </div>

            <div className="border-t border-slate-800/80 pt-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white">What {activeNpc.name} Remembers</h3>
                <span className="text-[11px] text-slate-400 truncate max-w-[130px]">
                  {npcState.lastTopic}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-slate-300">
                {npcState.memorySummary}
              </p>
            </div>

            <div className="border-t border-slate-800/80 pt-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Recorded Memories</h3>
                <span className="font-mono text-xs text-slate-400">
                  {npcState.keyMemories.length}/10
                </span>
              </div>
              {npcState.keyMemories.length === 0 ? (
                <p className="text-xs leading-relaxed text-slate-400">
                  No key memories recorded yet. Share your motives, make a promise, or ask pointed questions to shape how {activeNpc.name} remembers you.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {npcState.keyMemories.map((memory, idx) => (
                    <li
                      key={`${idx}_${memory.slice(0, 16)}`}
                      className="rounded-lg border border-slate-800/90 bg-slate-900/55 px-3 py-2.5 text-xs leading-relaxed text-slate-200"
                    >
                      {memory}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}

        {activeTab === 'dossier' && (
          <>
            <div className="space-y-1.5">
              <h3 className="text-sm font-semibold text-white">{activeNpc.name}</h3>
              <p className="text-xs text-slate-400">
                {activeNpc.occupation} · {activeNpc.district}
              </p>
            </div>

            <div className="border-t border-slate-800/80 pt-4 space-y-2">
              <h4 className="text-xs font-semibold text-slate-200">Background Story</h4>
              <p className="text-xs leading-relaxed text-slate-300">
                {activeNpc.backgroundStory}
              </p>
            </div>

            <div className="border-t border-slate-800/80 pt-4 space-y-2">
              <h4 className="text-xs font-semibold text-slate-200">Personality & Voice</h4>
              <p className="text-xs leading-relaxed text-slate-300">
                {activeNpc.personality}
              </p>
              <p className="text-xs leading-relaxed text-slate-400">
                Style: {activeNpc.communicationStyle}
              </p>
            </div>

            <div className="border-t border-slate-800/80 pt-4 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <ShieldAlert className="h-3.5 w-3.5 text-purple-400 shrink-0" aria-hidden="true" />
                <h4>Knowledge Boundaries</h4>
              </div>
              <p className="text-xs leading-relaxed text-slate-300">
                {activeNpc.knowledgeBoundaries}
              </p>
            </div>

            <div className="border-t border-slate-800/80 pt-4">
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-900/70 px-3.5 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-red-500/50 hover:text-red-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset {activeNpc.name} Memory</span>
                </button>
              ) : (
                <div className="space-y-2.5 rounded-lg border border-red-900/60 bg-red-950/20 p-3">
                  <p className="text-xs text-red-200">
                    Clear conversation history and relationship memory with {activeNpc.name}?
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onResetNpcMemory(activeNpc.id);
                        setConfirmReset(false);
                      }}
                      className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-500"
                    >
                      Confirm Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {activeTab === 'citylog' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">NeoCity Interaction Log</h3>
                <span className="font-mono text-[11px] text-slate-400">
                  {recentCityEvents.length} recorded exchanges
                </span>
              </div>
              {recentCityEvents.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const lines = [
                      '# NeoCity AI — Interaction Chronicle',
                      `Exported: ${new Date().toISOString()}`,
                      '',
                      ...recentCityEvents.map((msg) => {
                        const npc = NPC_MAP[msg.npcId];
                        return [
                          `## ${npc.name} (${msg.district})`,
                          `- Emotion: ${msg.emotion}`,
                          `- Relationship Delta: ${msg.relationshipDelta >= 0 ? `+${msg.relationshipDelta}` : msg.relationshipDelta}`,
                          msg.memoryNote ? `- Saved Memory: ${msg.memoryNote}` : null,
                          `- Dialogue: ${msg.text}`,
                          '',
                        ]
                          .filter(Boolean)
                          .join('\n');
                      }),
                    ].join('\n');
                    const blob = new Blob([lines], { type: 'text/markdown;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement('a');
                    link.href = url;
                    link.download = 'neocity-chronicle.md';
                    link.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/70 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-blue-500/50 hover:text-white whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
                  <span>Export Log</span>
                </button>
              )}
            </div>

            {recentCityEvents.length === 0 ? (
              <p className="text-xs leading-relaxed text-slate-400">
                Your city timeline will record interactions, emotional shifts, and saved memories across all five NeoCity districts as you speak with characters.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {recentCityEvents.map((msg) => {
                  const npc = NPC_MAP[msg.npcId];
                  const deltaLabel =
                    msg.relationshipDelta > 0
                      ? `+${msg.relationshipDelta} Trust`
                      : msg.relationshipDelta < 0
                        ? `${msg.relationshipDelta} Trust`
                        : 'Neutral';
                  return (
                    <li key={msg.id}>
                      <button
                        type="button"
                        onClick={() => onSelectNpcFromLog(msg.npcId)}
                        className="w-full rounded-lg border border-slate-800/90 bg-slate-900/50 p-3 text-left transition-colors hover:border-blue-500/40 hover:bg-slate-900"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-white">{npc.name}</span>
                          <span
                            className={`font-mono text-[11px] ${
                              msg.relationshipDelta > 0
                                ? 'text-sky-300'
                                : msg.relationshipDelta < 0
                                  ? 'text-amber-300'
                                  : 'text-slate-400'
                            }`}
                          >
                            {deltaLabel}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-300 line-clamp-2">{msg.text}</p>
                        <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-400">
                          <span>{msg.emotion}</span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{msg.district}</span>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
