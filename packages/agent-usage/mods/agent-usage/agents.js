// Agent registry for Agent Usage: order, labels, icons, cost marking.
// Claude and Codex keep their historical behaviour; antigravity and cursor are additive.

export const AGENTS = [
  { id: "claude", label: "Claude", icon: "icons/claude.svg", est: false, stale: true },
  { id: "codex", label: "Codex", icon: "icons/codex.svg", est: true, stale: false },
  { id: "antigravity", label: "Antigravity", icon: "icons/antigravity.svg", est: false, stale: false },
  { id: "cursor", label: "Cursor", icon: "icons/cursor.svg", est: false, stale: false },
];

export const AGENT_IDS = AGENTS.map((a) => a.id);

export const AGENT_LABELS = Object.fromEntries(AGENTS.map((a) => [a.id, a.label]));

export const AGENT_ICONS = Object.fromEntries(AGENTS.map((a) => [a.id, a.icon]));

export const agentMeta = (id) => AGENTS.find((a) => a.id === id) ?? AGENTS[0];

export const agentLabel = (id) => agentMeta(id).label;

/** Agents that only contribute limit readings (no local token rows yet). */
export const LIMIT_ONLY = new Set(["antigravity", "cursor"]);
