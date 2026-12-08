import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { createApiApp } from '../server.ts';

let server: Server;
let baseUrl = '';

before(async () => {
  const app = createApiApp({ rateLimitMax: 20, rateLimitWindowMs: 60_000 });
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

describe('NeoCity API Security & Validation Endpoints', () => {
  it('returns health status with hardened HTTP security headers', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');
    const body = (await res.json()) as { ok: boolean };
    assert.equal(body.ok, true);
  });

  it('rejects unknown NPC IDs, empty messages, and non-object JSON payloads', async () => {
    const badNpcRes = await fetch(`${baseUrl}/api/npc/interact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ npcId: 'rogue_hacker', message: 'Hello' }),
    });
    assert.equal(badNpcRes.status, 400);

    const emptyMsgRes = await fetch(`${baseUrl}/api/npc/interact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ npcId: 'arjun', message: '   \u0000  ' }),
    });
    assert.equal(emptyMsgRes.status, 400);

    const arrayBodyRes = await fetch(`${baseUrl}/api/npc/interact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(['not', 'an', 'object']),
    });
    assert.equal(arrayBodyRes.status, 400);
  });

  it('blocks cross-origin POST attempts with 403', async () => {
    const res = await fetch(`${baseUrl}/api/npc/interact`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://untrusted-attacker.example',
      },
      body: JSON.stringify({ npcId: 'arjun', message: 'Status report?' }),
    });
    assert.equal(res.status, 403);
  });

  it('validates /api/npc/speak and /api/npc/transcribe payloads strictly', async () => {
    const badSpeak = await fetch(`${baseUrl}/api/npc/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ npcId: 'unknown', text: 'Hello' }),
    });
    assert.equal(badSpeak.status, 400);

    const badAudio = await fetch(`${baseUrl}/api/npc/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioBase64: 'invalid-!@#$-payload', mimeType: 'audio/webm' }),
    });
    assert.equal(badAudio.status, 400);
  });

  it('enforces 429 rate limiting when request threshold is exceeded', async () => {
    const tightApp = createApiApp({ rateLimitMax: 2, rateLimitWindowMs: 60_000 });
    let tightUrl = '';
    const tightServer = await new Promise<Server>((resolve) => {
      const s = tightApp.listen(0, '127.0.0.1', () => {
        const addr = s.address();
        if (addr && typeof addr === 'object') {
          tightUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve(s);
      });
    });

    try {
      const makeCall = () =>
        fetch(`${tightUrl}/api/npc/speak`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ npcId: 'arjun', text: '' }),
        });

      const first = await makeCall();
      const second = await makeCall();
      const third = await makeCall();

      assert.equal(first.status, 400);
      assert.equal(second.status, 400);
      assert.equal(third.status, 429);
      assert.ok(third.headers.get('retry-after'));
    } finally {
      await new Promise<void>((resolve) => tightServer.close(() => resolve()));
    }
  });
});
