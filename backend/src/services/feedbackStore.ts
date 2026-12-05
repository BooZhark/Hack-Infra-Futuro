import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { FeedbackEntry, SEED_FEEDBACK } from "../data/elGolfCatalog.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, "../../data");
const feedbackFile = path.join(dataDir, "feedback.json");

function ensureStore(): FeedbackEntry[] {
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  if (!fs.existsSync(feedbackFile)) {
    fs.writeFileSync(feedbackFile, JSON.stringify(SEED_FEEDBACK, null, 2), "utf8");
    return [...SEED_FEEDBACK];
  }
  try {
    const raw = fs.readFileSync(feedbackFile, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FeedbackEntry[]) : [...SEED_FEEDBACK];
  } catch {
    return [...SEED_FEEDBACK];
  }
}

export function listFeedback(): FeedbackEntry[] {
  return ensureStore();
}

export function addFeedback(entry: {
  zoneId: string;
  role: string;
  priorities: string[];
  comment: string;
}): FeedbackEntry {
  const items = ensureStore();
  const created: FeedbackEntry = {
    id: `fb-${Date.now()}`,
    zoneId: entry.zoneId,
    role: entry.role || "Vecino",
    priorities: entry.priorities.slice(0, 6),
    comment: entry.comment.trim(),
    createdAt: new Date().toISOString(),
    isSeed: false,
  };
  const updated = [created, ...items];
  fs.writeFileSync(feedbackFile, JSON.stringify(updated, null, 2), "utf8");
  return created;
}
