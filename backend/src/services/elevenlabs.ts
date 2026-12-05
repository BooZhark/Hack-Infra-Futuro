import { config } from "../config.js";

export interface TtsResult {
  ok: boolean;
  configured: boolean;
  audioBuffer?: Buffer;
  contentType?: string;
  error?: string;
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

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);

  try {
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
          model_id: "eleven_multilingual_v2",
          voice_settings: {
            stability: 0.45,
            similarity_boost: 0.75,
          },
        }),
        signal: controller.signal,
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
    return {
      ok: true,
      configured: true,
      audioBuffer: Buffer.from(arrayBuf),
      contentType: "audio/mpeg",
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      error: err instanceof Error ? err.message : "Error llamando a ElevenLabs",
    };
  } finally {
    clearTimeout(timer);
  }
}
