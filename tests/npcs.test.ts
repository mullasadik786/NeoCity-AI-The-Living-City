import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  NPCS,
  NPC_MAP,
  computeLevelFromXp,
  computeTrustTier,
} from '../src/shared/npcs.ts';

describe('NeoCity NPC Registry & Progression', () => {
  it('defines all five distinct NeoCity NPCs with unique IDs, districts, and voices', () => {
    assert.equal(NPCS.length, 5);
    const ids = new Set(NPCS.map((n) => n.id));
    const voices = new Set(NPCS.map((n) => n.voiceName));
    const districts = new Set(NPCS.map((n) => n.district));

    assert.equal(ids.size, 5);
    assert.equal(voices.size, 5);
    assert.equal(districts.size, 5);

    for (const npc of NPCS) {
      assert.ok(npc.systemPrompt.length > 50, `${npc.id} should have a detailed system prompt`);
      assert.ok(npc.knowledgeBoundaries.length > 30, `${npc.id} should define knowledge boundaries`);
      assert.ok(npc.starterPrompts.length === 3, `${npc.id} should provide 3 starter prompts`);
      assert.equal(NPC_MAP[npc.id].name, npc.name);
    }
  });

  it('computes accurate trust tiers across all score thresholds', () => {
    assert.equal(computeTrustTier(-100), 'Hostile');
    assert.equal(computeTrustTier(-41), 'Hostile');
    assert.equal(computeTrustTier(-40), 'Guarded');
    assert.equal(computeTrustTier(-11), 'Guarded');
    assert.equal(computeTrustTier(-10), 'Neutral Acquaintance');
    assert.equal(computeTrustTier(0), 'Neutral Acquaintance');
    assert.equal(computeTrustTier(14), 'Neutral Acquaintance');
    assert.equal(computeTrustTier(15), 'Friendly Contact');
    assert.equal(computeTrustTier(39), 'Friendly Contact');
    assert.equal(computeTrustTier(40), 'Trusted Ally');
    assert.equal(computeTrustTier(69), 'Trusted Ally');
    assert.equal(computeTrustTier(70), 'Confidant');
    assert.equal(computeTrustTier(100), 'Confidant');
  });

  it('computes player level cleanly from XP with bounds', () => {
    assert.equal(computeLevelFromXp(0), 1);
    assert.equal(computeLevelFromXp(99), 1);
    assert.equal(computeLevelFromXp(100), 2);
    assert.equal(computeLevelFromXp(450), 5);
    assert.equal(computeLevelFromXp(-50), 1);
    assert.equal(computeLevelFromXp(50000), 100);
  });
});
