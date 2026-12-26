import { versionNumbers } from './versions';
import { cleanNote } from './clientNote';

/** A client's answer to a plan, given on the page their architect sent them. */
export type ClientReply = { kind: 'yes' | 'change'; text: string; at: string };
/** The answer as the professional sees it. earlier: a newer link has been made since the one that was answered. before: the answers given before it, the latest first. */
export type VersionReply = ClientReply & { version?: number };
export type ProjectReply = VersionReply & { projectId: string; earlier: boolean; before: VersionReply[] };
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

type Share = { projectId?: string; createdAt?: string; token?: string; studio?: boolean; version?: { no?: number } } & StoredReplies;
/** The answers on each project, whichever of its versions they came from: the latest one, with the others under `before`. */
export function latestReplies(shares: Share[]): ProjectReply[] {
  const byProject = new Map<string, Share[]>();
  for (const s of shares) if (s.projectId) byProject.set(s.projectId, [...(byProject.get(s.projectId) ?? []), s]);
  return [...byProject].flatMap(([projectId, sent]) => {
    const no = versionNumbers(sent.filter((s) => s.studio && s.token).map((s) => ({ token: s.token!, createdAt: s.createdAt, no: s.version?.no })));
    const newest = sent.map((s) => String(s.createdAt ?? '')).sort().pop()!;
    const all = sent.flatMap((s) => allReplies(s).map((r) => ({ ...r, version: no.get(s.token ?? ''), sent: String(s.createdAt ?? '') }))).sort((a, b) => b.at.localeCompare(a.at));
    if (!all.length) return [];
    const [last, ...before] = all.map(({ sent: _s, ...r }) => (r.version ? r : { kind: r.kind, text: r.text, at: r.at }));
    return [{ projectId, ...last, earlier: all[0].sent < newest, before }];
  });
}
