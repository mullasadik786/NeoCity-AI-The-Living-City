import { useState } from 'react';
import { User } from 'lucide-react';
import type { NpcProfile } from '../shared/npcs';

interface NpcAvatarProps {
  npc: NpcProfile;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-10 h-10',
  md: 'w-12 h-12',
  lg: 'w-16 h-16',
};

const ACCENT_RINGS: Record<NpcProfile['accentColor'], string> = {
  blue: 'ring-blue-500/40',
  cyan: 'ring-sky-400/40',
  purple: 'ring-purple-500/40',
  indigo: 'ring-indigo-400/40',
  violet: 'ring-violet-500/40',
};

export function NpcAvatar({ npc, size = 'md', className = '' }: NpcAvatarProps) {
  const [failed, setFailed] = useState(false);

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-xl bg-slate-900 ring-1 ${ACCENT_RINGS[npc.accentColor]} ${SIZE_CLASSES[size]} ${className}`}
    >
      {!failed ? (
        <img
          src={npc.avatarUrl}
          alt={`${npc.name}, ${npc.title}`}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover object-top"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950 text-slate-300">
          <User className="h-5 w-5" aria-hidden="true" />
        </div>
      )}
    </div>
  );
}
