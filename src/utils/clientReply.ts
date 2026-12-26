import { cleanNote } from './clientNote';

/** A client's answer to a plan, given on the page their architect sent them. */
export type ClientReply = { kind: 'yes' | 'change'; text: string; at: string };
/** The answer as the professional sees it. earlier: a newer link has been made since the one that was answered. before: the answers given before it, the latest first. */
export type ProjectReply = ClientReply & { projectId: string; earlier: boolean; before: ClientReply[] };
/** What a shared link keeps: the latest answer, and every answer in the order given. An older link has only the latest. */
export type StoredReplies = { reply?: ClientReply | null; replies?: ClientReply[] | null };
export const REPLIES_KEPT = 20;
export const allReplies = (s: StoredReplies): ClientReply[] => s.replies?.length ? s.replies : s.reply ? [s.reply] : [];
/** A new answer goes after the ones before it. The same answer sent twice is one answer. */
export function addReply(s: StoredReplies, reply: ClientReply): ClientReply[] {
  const all = allReplies(s), last = all[all.length - 1];
  return [...(last && last.kind === reply.kind && last.text === reply.text ? all.slice(0, -1) : all), reply].slice(-REPLIES_KEPT);
}

export function cleanReply(kind: unknown, text: unknown): { error: string } | { kind: ClientReply['kind']; text: string } {
  if (kind === 'yes') return { kind, text: '' };
  if (kind !== 'change') return { error: 'Please choose an answer.' };
  const words = cleanNote(text);
  return words ? { kind, text: words } : { error: 'Please write what you would like to change.' };
}

/** The answers on each project, whichever of its links they came from: the latest one, with the others under `before`. */
export function latestReplies(shares: ({ projectId?: string; createdAt?: string } & StoredReplies)[]): ProjectReply[] {
  const given = new Map<string, { reply: ClientReply; sent: string }[]>(), newest = new Map<string, string>();
  for (const s of shares) {
    if (!s.projectId) continue;
    const sent = String(s.createdAt ?? '');
    if (sent > (newest.get(s.projectId) ?? '')) newest.set(s.projectId, sent);
    const all = allReplies(s); if (all.length) given.set(s.projectId, [...(given.get(s.projectId) ?? []), ...all.map((reply) => ({ reply, sent }))]);
  }
  return [...given].map(([projectId, all]) => {
    const [last, ...before] = all.sort((a, b) => b.reply.at.localeCompare(a.reply.at));
    return { projectId, kind: last.reply.kind, text: last.reply.text, at: last.reply.at, earlier: last.sent < (newest.get(projectId) ?? ''), before: before.map((b) => b.reply) };
  });
}
