import { cleanNote } from './clientNote';

/** A client's answer to a plan, given on the page their architect sent them. A new answer replaces the one before. */
export type ClientReply = { kind: 'yes' | 'change'; text: string; at: string };
/** The answer as the professional sees it. earlier: a newer link has been made since the one that was answered. */
export type ProjectReply = ClientReply & { projectId: string; earlier: boolean };

export function cleanReply(kind: unknown, text: unknown): { error: string } | { kind: ClientReply['kind']; text: string } {
  if (kind === 'yes') return { kind, text: '' };
  if (kind !== 'change') return { error: 'Please choose an answer.' };
  const words = cleanNote(text);
  return words ? { kind, text: words } : { error: 'Please write what you would like to change.' };
}

/** The latest answer on each project, whichever of its links it came from. */
export function latestReplies(shares: { projectId?: string; createdAt?: string; reply?: ClientReply | null }[]): ProjectReply[] {
  const best = new Map<string, { reply: ClientReply; sent: string }>(), newest = new Map<string, string>();
  for (const s of shares) {
    if (!s.projectId) continue;
    const sent = String(s.createdAt ?? '');
    if (sent > (newest.get(s.projectId) ?? '')) newest.set(s.projectId, sent);
    if (s.reply && s.reply.at > (best.get(s.projectId)?.reply.at ?? '')) best.set(s.projectId, { reply: s.reply, sent });
  }
  return [...best].map(([projectId, { reply, sent }]) => ({ projectId, kind: reply.kind, text: reply.text, at: reply.at, earlier: sent < (newest.get(projectId) ?? '') }));
}
