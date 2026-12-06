import { config } from "../config.js";
import { withTimeout } from "../utils/http.js";
import { TtlCache } from "../utils/ttlCache.js";

export interface TtsResult {
  ok: boolean;
  configured: boolean;
  cached?: boolean;
  audioBuffer?: Buffer;
  contentType?: string;
  error?: string;
}

const ttsCache = new TtlCache<{ audioBuffer: Buffer; contentType: string }>(30 * 60 * 1000, 60);
const ttsStats = {
  liveCalls: 0,
  cacheHits: 0,
};

export function getTtsUsageStats() {
  return { ...ttsStats, cacheEntries: ttsCache.size };
}

export async function synthesizeSpeech(text: string): Promise<TtsResult> {
  if (!config.elevenLabsApiKey) {
    return {
      ok: false,
      configured: false,
      error: "ELEVENLABS_API_KEY no está configurada en .env",
    };
  }

  const cleanText = text.trim().slice(0, 800);
  if (!cleanText) {
    return { ok: false, configured: true, error: "Texto vacío" };
  }

  const cacheKey = `${config.elevenLabsVoiceId}:${cleanText}`;
  const hit = ttsCache.get(cacheKey);
  if (hit) {
    ttsStats.cacheHits += 1;
    return {
      ok: true,
      configured: true,
      cached: true,
      audioBuffer: hit.audioBuffer,
      contentType: hit.contentType,
    };
  }

  const modelId = (process.env.ELEVENLABS_MODEL_ID || "eleven_flash_v2_5").trim();

  try {
    ttsStats.liveCalls += 1;
    return await withTimeout(20000, async (signal) => {
      const res = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(config.elevenLabsVoiceId)}`,
        {
          method: "POST",
          headers: {
            "xi-api-key": config.elevenLabsApiKey,
            "Content-Type": "application/json",
            Accept: "audio/mpeg",
          },
          body: JSON.stringify({
            text: cleanText,
            model_id: modelId,
            voice_settings: {
              stability: 0.45,
              similarity_boost: 0.75,
            },
          }),
          signal,
        }
      );

      if (!res.ok) {
        const errText = await res.text();
        return {
          ok: false,
          configured: true,
          error: `ElevenLabs HTTP ${res.status}: ${errText.slice(0, 180)}`,
        };
      }

      const arrayBuf = await res.arrayBuffer();
      const audioBuffer = Buffer.from(arrayBuf);
      const contentType = "audio/mpeg";
      ttsCache.set(cacheKey, { audioBuffer, contentType });

      return {
        ok: true,
        configured: true,
        cached: false,
        audioBuffer,
        contentType,
      };
    });
  } catch (err) {
    return {
      ok: false,
      configured: true,
      error: err instanceof Error ? err.message : "Error llamando a ElevenLabs",
    };
  }
}
