import { createHash } from 'crypto';
import { gunzipSync, gzipSync } from 'zlib';
import { getAdminDb } from '@/lib/firebase-admin';
import { clientActs } from './clientReply';
import type { SealedSignoff, Signoff } from './signoff';
import type { ShareSnapshot } from './shareSnapshot';
import { sorted, versionNumbers, type Compared, type Version, type VersionDesign } from './versions';

/** Server side of versions. A version is a share made in neevv studio; its locked design is kept beside it, packed. */
type Sent = Version & { compared: Compared; total: number | null; note: string };

const FIELDS = ['createdAt', 'revoked', 'views', 'reply', 'replies', 'version', 'snapshot.studio', 'snapshot.cost', 'snapshot.note', 'snapshot.facts', 'signoff.name', 'signoff.at'];
export const sharesOf = (ownerId: string, projectId: string) => getAdminDb().collection('shares').where('ownerId', '==', ownerId).where('projectId', '==', projectId).select(...FIELDS);

export const comparedOf = (s: Pick<ShareSnapshot, 'studio' | 'cost' | 'facts'>): Compared => ({ layout: s.studio!.layout, finish: s.studio!.finish, sqft: s.studio!.sqft, facing: s.studio!.facing, cost: s.cost?.total ?? null, plot: s.facts?.find((f) => f.label === 'Plot')?.value });

/** Every version of a project, the latest first. */
export function versionsFrom(docs: { id: string; data: () => FirebaseFirestore.DocumentData }[]): Sent[] {
  const studio = docs.map((d) => ({ id: d.id, d: d.data() })).filter(({ d }) => d.snapshot?.studio);
  const no = versionNumbers(studio.map(({ id, d }) => ({ token: id, createdAt: d.createdAt, no: d.version?.no })));
  return studio.map(({ id, d }) => ({
    token: id, no: no.get(id)!, at: String(d.createdAt), request: d.version?.request ?? '', changes: d.version?.changes ?? [], key: d.version?.key ?? '', drawings: !!d.version?.design,
    live: !d.revoked, views: d.views ?? 0, replies: clientActs(d), signed: d.signoff ? { name: d.signoff.name, at: d.signoff.at } : null, compared: comparedOf(d.snapshot), total: d.snapshot.cost?.total ?? null, note: d.snapshot.note ?? '',
  })).sort((a, b) => b.no - a.no);
}
/** Without the parts that only the server needs. */
export const forScreen = ({ compared: _c, total: _t, note: _n, ...v }: Sent): Version => v;

/** A short code worked out from everything that was signed: the plan, the cost, the words, the name, the signature and the time. */
export function seal(d: FirebaseFirestore.DocumentData, s: Signoff): string {
  const { no, name, signature, statement, at } = s;
  const hash = createHash('sha256').update(JSON.stringify(sorted({ snapshot: d.snapshot, sent: d.createdAt, request: d.version?.request ?? '', changes: d.version?.changes ?? [], signoff: { no, name, signature, statement, at } }))).digest('hex');
  return hash.slice(0, 16).toUpperCase().replace(/(.{4})(?=.)/g, '$1-');
}
/** The signature on a version. Its code is left out if the record is no longer what was signed. */
export function sealedSignoff(d: FirebaseFirestore.DocumentData): SealedSignoff | null {
  if (!d.signoff) return null;
  const { no, name, signature, statement, at, code } = d.signoff as SealedSignoff, intact = seal(d, { no, name, signature, statement, at }) === code;
  if (!intact) console.error('A sign-off record does not match its code:', d.token);
  return { no, name, signature, statement, at, code: intact ? code : '' };
}

const designs = () => getAdminDb().collection('shareDesigns');
export const designRef = (token: string) => designs().doc(token);
export const packDesign = (ownerId: string, d: VersionDesign) => ({ ownerId, projectId: d.projectId, packed: gzipSync(JSON.stringify(d)) });
export async function readDesign(ownerId: string, token: string): Promise<VersionDesign | null> {
  const d = (await designs().doc(token).get()).data();
  return d && d.ownerId === ownerId ? JSON.parse(gunzipSync(d.packed).toString('utf8')) : null;
}
