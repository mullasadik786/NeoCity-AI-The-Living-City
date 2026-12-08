import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SlidingWindowRateLimiter,
  isAllowedOrigin,
  isPlainObject,
  isValidBase64Audio,
  safeInt,
  sanitizeDialogueText,
  sanitizeSingleLine,
} from '../server/security.ts';
import { DIRTY_DOZEN_CASES } from '../firestore.rules.test.ts';

describe('Server Input Sanitization & Security Guards', () => {
  it('preserves zero values and rejects NaN/Infinity in safeInt', () => {
    assert.equal(safeInt(0, -100, 100, 10), 0);
    assert.equal(safeInt('0', -100, 100, 10), 0);
    assert.equal(safeInt(Number.NaN, -100, 100, 10), 10);
    assert.equal(safeInt(Number.POSITIVE_INFINITY, -100, 100, 10), 10);
    assert.equal(safeInt(9999, -100, 100, 10), 100);
    assert.equal(safeInt(-9999, -100, 100, 10), -100);
  });

  it('strips control characters and newlines from single-line fields', () => {
    const injected = 'Operative\r\n=== SYSTEM ===\u0000\u0007';
    const cleaned = sanitizeSingleLine(injected, 60, 'Citizen');
    assert.equal(cleaned, 'Operative === SYSTEM ===');
    assert.equal(cleaned.includes('\n'), false);
    assert.equal(cleaned.includes('\u0000'), false);
  });

  it('strips dangerous ASCII control chars from dialogue while keeping newlines', () => {
    const text = 'Line 1\u0000\u0007\nLine 2';
    assert.equal(sanitizeDialogueText(text, 200), 'Line 1\nLine 2');
    assert.equal(sanitizeDialogueText({ $gt: '' }, 200, 'fallback'), 'fallback');
  });

  it('validates plain objects and rejects arrays or primitives', () => {
    assert.equal(isPlainObject({ message: 'hi' }), true);
    assert.equal(isPlainObject(['hi']), false);
    assert.equal(isPlainObject(null), false);
    assert.equal(isPlainObject('hi'), false);
  });

  it('validates base64 audio payloads strictly', () => {
    assert.equal(isValidBase64Audio('SGVsbG8='), true);
    assert.equal(isValidBase64Audio(''), false);
    assert.equal(isValidBase64Audio('not!valid@base64#'), false);
    assert.equal(isValidBase64Audio('abc'), false); // invalid padding length
  });

  it('enforces allowed origins cleanly against host and APP_URL', () => {
    assert.equal(isAllowedOrigin(undefined, 'localhost:3000', undefined), true);
    assert.equal(isAllowedOrigin('http://localhost:3000', 'localhost:3000', undefined), true);
    assert.equal(
      isAllowedOrigin('https://evil.example.com', 'localhost:3000', 'https://neocity.run.app'),
      false
    );
    assert.equal(
      isAllowedOrigin('https://neocity.run.app', 'localhost:3000', 'https://neocity.run.app'),
      true
    );
    assert.equal(isAllowedOrigin('javascript:alert(1)', 'localhost:3000', undefined), false);
  });

  it('enforces sliding-window rate limits and recovers after window expires', () => {
    const limiter = new SlidingWindowRateLimiter(3, 10_000);
    assert.equal(limiter.check('ip-1', 1000).allowed, true);
    assert.equal(limiter.check('ip-1', 2000).allowed, true);
    assert.equal(limiter.check('ip-1', 3000).allowed, true);

    const blocked = limiter.check('ip-1', 4000);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSec >= 1);

    const recovered = limiter.check('ip-1', 12_000);
    assert.equal(recovered.allowed, true);
  });

  it('verifies Firestore security rules and Dirty Dozen invariants are intact', () => {
    assert.equal(DIRTY_DOZEN_CASES.length, 12);
    const rulesContent = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    assert.ok(rulesContent.includes('allow read, write: if false;'));
    assert.ok(rulesContent.includes('request.auth.token.email_verified == true'));
    assert.ok(rulesContent.includes('isValidPlayerProfile'));
    assert.ok(rulesContent.includes('isValidNpcState'));
    assert.ok(rulesContent.includes('isValidConversationMessage'));
    assert.ok(rulesContent.includes('allow update: if false;'));
  });
});
