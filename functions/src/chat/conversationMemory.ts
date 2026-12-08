export interface RecentTurn {
  role: "customer" | "assistant" | "staff";
  text: string;
  at: number;
}

export const MAX_RECENT_TURNS = 6;
export const MAX_TURN_CHARS = 300;

const VALID_ROLES = new Set(["customer", "assistant", "staff"]);

function normalizeTurn(raw: unknown): RecentTurn | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as Record<string, unknown>;
  if (typeof t.role !== "string" || !VALID_ROLES.has(t.role)) return null;
  if (typeof t.text !== "string") return null;
  if (typeof t.at !== "number" || !Number.isFinite(t.at)) return null;
  const text = t.text.trim().slice(0, MAX_TURN_CHARS);
  if (!text) return null;
  return { role: t.role as RecentTurn["role"], text, at: t.at };
}

function normalizeList(value: unknown): RecentTurn[] {
  if (!Array.isArray(value)) return [];
  const out: RecentTurn[] = [];
  for (const item of value) {
    const turn = normalizeTurn(item);
    if (turn) out.push(turn);
  }
  return out;
}

/** Agrega turnos al final, descarta invalidos y conserva solo los ultimos MAX_RECENT_TURNS. */
export function appendTurns(existing: unknown, ...turns: RecentTurn[]): RecentTurn[] {
  const merged = [...normalizeList(existing), ...normalizeList(turns)];
  return merged.slice(-MAX_RECENT_TURNS);
}

export function readRecentTurns(convData: Record<string, unknown> | undefined): RecentTurn[] {
  if (!convData || typeof convData !== "object") return [];
  return normalizeList(convData.recentTurns).slice(-MAX_RECENT_TURNS);
}
