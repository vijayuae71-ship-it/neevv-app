import { versionNumbers } from './versions';
import { cleanNote } from './clientNote';

/** A client's answer to a plan, given on the page their architect sent them. */
export type ClientReply = { kind: 'yes' | 'change' | 'signed'; text: string; at: string; /** who signed */ name?: string };
/** The answer as the professional sees it. earlier: a newer link has been made since the one that was answered. before: the answers given before it, the latest first. */
export type VersionReply = ClientReply & { version?: number };
export type ProjectReply = VersionReply & { projectId: string; earlier: boolean; before: VersionReply[]; /** the latest version, when only an earlier one has been signed */ unsigned?: number };
/** What a shared link keeps: the latest answer, and every answer in the order given. An older link has only the latest. */
export type StoredReplies = { reply?: ClientReply | null; replies?: ClientReply[] | null; signoff?: { name: string; at: string } | null };
export const REPLIES_KEPT = 20;
export const allReplies = (s: StoredReplies): ClientReply[] => s.replies?.length ? s.replies : s.reply ? [s.reply] : [];
/** Everything the client did on this version, in order: the answers, and the signature. */
export const clientActs = (s: StoredReplies): ClientReply[] => s.signoff ? [...allReplies(s), { kind: 'signed' as const, text: '', name: s.signoff.name, at: s.signoff.at }].sort((a, b) => a.at.localeCompare(b.at)) : allReplies(s);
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
    const all = sent.flatMap((s) => clientActs(s).map((r) => ({ ...r, version: no.get(s.token ?? ''), sent: String(s.createdAt ?? '') }))).sort((a, b) => b.at.localeCompare(a.at));
    if (!all.length) return [];
    const [last, ...before] = all.map(({ sent: _s, ...r }) => (r.version ? r : { kind: r.kind, text: r.text, at: r.at }));
    const signed = Math.max(0, ...all.map((r) => (r.kind === 'signed' ? r.version ?? 0 : 0))), latest = Math.max(0, ...no.values());
    return [{ projectId, ...last, earlier: all[0].sent < newest, before, ...(signed && signed < latest ? { unsigned: latest } : {}) }];
  });
}
