# Security Summary

**Reviewed Files**: 11
**Issues Resolved**: 5

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Zero-Score Fallback Bug & Non-Finite Input | `server.ts` | 154 | `Number(val) \|\| default` treated valid `0` relationship scores as falsy and accepted `NaN`/`Infinity` inputs. | Medium | Fixed | Added `safeInt()` in `server/security.ts` using `Number.isFinite` and strict range clamping. |
| Missing Rate Limiting & Cross-Origin Guard | `server.ts` | 135 | `/api/npc/*` routes accepted unrestricted burst traffic and cross-origin POST requests. | High | Fixed | Added `SlidingWindowRateLimiter` (45 req/min/IP with `Retry-After`) and `isAllowedOrigin()` host/APP_URL verification. |
| Prompt Delimiter & Control-Char Injection | `server.ts` | 200 | Untrusted player inputs and single-line metadata could include newlines or ASCII control characters inside prompt sections. | Medium | Fixed | Added `sanitizeSingleLine()` / `sanitizeDialogueText()` and isolated player speech inside `<player_utterance>` delimiters. |
| Unvalidated Base64 Audio Payload | `server.ts` | 452 | `/api/npc/transcribe` accepted arbitrary strings without Base64 format or padding checks. | Medium | Fixed | Added `isValidBase64Audio()` enforcing strict Base64 character set, padding, and 5.5 MB upper bound. |
| Unvalidated Local Storage Hydration | `src/App.tsx` | 51 | Demo mode trusted parsed `localStorage` JSON directly without schema or numeric range clamping. | Low | Fixed | Hardened `loadDemoState()` to validate types, filter NPC IDs, and clamp XP/reputation/relationship scores. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server.ts` | `GEMINI_API_KEY` is loaded strictly on the server via `process.env` and never bundled into client code. |
| Database Access Control | `firestore.rules` | Default-deny rules restrict reads/writes to verified account owners (`request.auth.uid == userId` and `email_verified == true`) with strict schema blueprints and server timestamps. |
| HTTP Security Headers | `server.ts` | Disables `x-powered-by` and sets `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and `Strict-Transport-Security` (production). |
| Safe Rendering & Exports | `src/App.tsx`, `src/components/DossierSidebar.tsx` | Uses React safe text bindings (no `dangerouslySetInnerHTML`) and client-side `Blob` downloads for conversation exports. |
| Dependency Audit | `bun.lock` | `bun audit` flagged a transitive `@grpc/grpc-js` advisory under `firebase` Node gRPC transport; unreachable in browser WebChannel/HTTPS runtime and server does not import `firebase`. |

## PoC Verification

### 1. Cross-Origin API Abuse & Quota Exhaustion
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Origin Verification & Rate Limiting |
| Impact | High |
| Affected File | `server.ts:144` |
| Test Scenario | `POST /api/npc/interact` with header `Origin: https://untrusted-attacker.example` and rapid burst exceeding limit |

#### How It Was Fixed
Added `guardApiMutation` middleware in `server.ts` calling `isAllowedOrigin()` and `SlidingWindowRateLimiter.check()` from `server/security.ts`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Cross-origin `POST /api/npc/interact` arrives at `guardApiMutation` | Enters origin guard |
| 2 | `isAllowedOrigin(origin, host, process.env.APP_URL)` compares origin against request host and `APP_URL` | Mismatch returns `false` |
| 3 | Handler responds immediately with HTTP `403` before touching rate limiter or Gemini | **Blocked Safely** |
| 4 | Same-origin burst exceeding `rateLimitMax` reaches `limiter.check(clientKey)` | Returns `allowed: false`, HTTP `429` + `Retry-After` |

#### Conclusion
**Fix Verified** - Cross-origin POST requests are rejected with `403` and high-frequency bursts are throttled with `429` before reaching Gemini API calls.

### 2. Zero-Score & Malformed JSON / Audio Payload Injection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Numeric Coercion Bug & Unvalidated Input Shape |
| Impact | Medium |
| Affected File | `server.ts:218`, `server.ts:466` |
| Test Scenario | `POST /api/npc/interact` with `relationshipScore: 0` or array body `["bad"]`; `POST /api/npc/transcribe` with `audioBase64: "invalid-!@#$"` |

#### How It Was Fixed
Replaced falsy `||` numeric fallbacks with `safeInt()`, added `isPlainObject()` on request bodies, and added `isValidBase64Audio()` for audio uploads.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Array JSON body arrives at `guardApiMutation` | `isPlainObject(req.body)` returns `false`, returning HTTP `400` |
| 2 | `relationshipScore: 0` passes into `safeInt(0, -100, 100, 10)` | `Number.isFinite(0)` is `true`, preserving `0` accurately |
| 3 | Non-Base64 string arrives at `/api/npc/transcribe` | `isValidBase64Audio()` fails regex/padding check and returns HTTP `400` |

#### Conclusion
**Fix Verified** - Non-object payloads, malformed Base64 audio, and invalid numeric inputs are rejected cleanly with `400`, while valid `0` relationship scores are preserved.
