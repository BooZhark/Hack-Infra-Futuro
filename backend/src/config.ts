import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, "../../.env");

dotenv.config({ path: rootEnvPath });
dotenv.config();

export const config = {
  port: Number(process.env.PORT || 8000),
  cromaApiKey: (process.env.CROMA_API_KEY || "").trim(),
  llmBaseUrl: (process.env.LLM_BASE_URL || "").trim().replace(/\/+$/, ""),
  llmApiKey: (process.env.LLM_API_KEY || "").trim(),
  llmModel: (process.env.LLM_MODEL || "mistral-small-latest").trim(),
  firecrawlApiKey: (process.env.FIRECRAWL_API_KEY || "").trim(),
  elevenLabsApiKey: (process.env.ELEVENLABS_API_KEY || "").trim(),
  elevenLabsVoiceId: (process.env.ELEVENLABS_VOICE_ID || "EXAVITQu4vr4xnSDxMaL").trim(),
};

export interface IntegrationStatus {
  croma: boolean;
  llm: boolean;
  firecrawl: boolean;
  elevenlabs: boolean;
}

export function getIntegrationStatus(): IntegrationStatus {
  return {
    croma: config.cromaApiKey.length > 0,
    llm: config.llmApiKey.length > 0 && config.llmBaseUrl.length > 0,
    firecrawl: config.firecrawlApiKey.length > 0,
    elevenlabs: config.elevenLabsApiKey.length > 0,
  };
}
