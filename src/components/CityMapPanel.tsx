import { MapPin, Navigation } from 'lucide-react';
import { CITY_SKYLINE_URL, NPCS, type NpcId, type NpcStateData } from '../shared/npcs';
import { NpcAvatar } from './NpcAvatar';

interface CityMapPanelProps {
  activeNpcId: NpcId;
  npcStates: Record<NpcId, NpcStateData>;
  onSelectNpc: (npcId: NpcId) => void;
  onEnterDialogue?: () => void;
}

export function CityMapPanel({
  activeNpcId,
  npcStates,
  onSelectNpc,
  onEnterDialogue,
}: CityMapPanelProps) {
  return (
    <section
      aria-label="NeoCity Interactive District Map"
      className="relative flex flex-col overflow-hidden rounded-xl border border-slate-800/90 bg-[#0A101E]"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 px-5 py-3.5">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-white">
            NeoCity Sector Network
          </h2>
          <p className="text-xs text-slate-400">
            Select a district node to travel and speak with its resident contact
          </p>
        </div>
        {onEnterDialogue && (
          <button
            type="button"
            onClick={onEnterDialogue}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-500 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
          >
            <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open Active Dialogue</span>
          </button>
        )}
      </div>

      <div className="relative min-h-[380px] sm:min-h-[440px] w-full overflow-hidden">
        <img
          src={CITY_SKYLINE_URL}
          alt="NeoCity nocturnal skyline across five districts"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#070B14] via-[#070B14]/45 to-[#070B14]/70"
        />

        {/* Subtle transit lines connecting NeoCity districts */}
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-45"
        >
          <line x1="24" y1="36" x2="48" y2="26" stroke="#38BDF8" strokeWidth="0.35" strokeDasharray="1.5 1.5" />
          <line x1="48" y1="26" x2="74" y2="42" stroke="#8B5CF6" strokeWidth="0.35" strokeDasharray="1.5 1.5" />
          <line x1="24" y1="36" x2="35" y2="66" stroke="#38BDF8" strokeWidth="0.35" strokeDasharray="1.5 1.5" />
          <line x1="35" y1="66" x2="64" y2="70" stroke="#8B5CF6" strokeWidth="0.35" strokeDasharray="1.5 1.5" />
          <line x1="74" y1="42" x2="64" y2="70" stroke="#6366F1" strokeWidth="0.35" strokeDasharray="1.5 1.5" />
          <line x1="48" y1="26" x2="64" y2="70" stroke="#3B82F6" strokeWidth="0.25" strokeDasharray="1 2" />
        </svg>

        {NPCS.map((npc) => {
          const state = npcStates[npc.id];
          const isActive = npc.id === activeNpcId;
          return (
            <button
              key={npc.id}
              type="button"
              onClick={() => onSelectNpc(npc.id)}
              style={{
                left: `${npc.mapPosition.x}%`,
                top: `${npc.mapPosition.y}%`,
              }}
              className={`group absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 ${
                isActive
                  ? 'z-20 border-blue-400/80 bg-[#0D172D]/95 shadow-lg shadow-blue-950/60 scale-105'
                  : 'z-10 border-slate-700/80 bg-[#0B1222]/85 hover:border-purple-400/70 hover:bg-[#111A30]/95'
              }`}
            >
              <NpcAvatar npc={npc} size="sm" />
              <div className="min-w-0 pr-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-white whitespace-nowrap">
                    {npc.name}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-300 whitespace-nowrap">
                  <MapPin className="h-3 w-3 text-blue-400 shrink-0" aria-hidden="true" />
                  <span className="truncate max-w-[115px]">{npc.districtCode}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-sky-300">{state.relationshipScore >= 0 ? `+${state.relationshipScore}` : state.relationshipScore}</span>
                </div>
                <div className="text-[11px] text-slate-400 whitespace-nowrap">
                  {state.emotionalState} · {state.trustTier}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Quick district selector strip for effortless mobile/keyboard navigation */}
      <div className="grid grid-cols-2 sm:grid-cols-5 border-t border-slate-800/80 divide-y sm:divide-y-0 sm:divide-x divide-slate-800/80 bg-[#080E1B]">
        {NPCS.map((npc) => {
          const state = npcStates[npc.id];
          const isActive = npc.id === activeNpcId;
          return (
            <button
              key={npc.id}
              type="button"
              onClick={() => onSelectNpc(npc.id)}
              className={`flex flex-col gap-0.5 px-3.5 py-2.5 text-left transition-colors ${
                isActive ? 'bg-blue-950/40 text-white' : 'text-slate-300 hover:bg-slate-900/60'
              }`}
            >
              <span className="text-xs font-medium truncate">{npc.name}</span>
              <span className="text-[11px] text-slate-400 truncate">
                {npc.districtCode} · {state.emotionalState}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
