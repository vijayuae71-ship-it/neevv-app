import { gunzipSync, gzipSync } from 'zlib';
import { getAdminDb } from '@/lib/firebase-admin';
import { allReplies } from './clientReply';
import type { ShareSnapshot } from './shareSnapshot';
import { versionNumbers, type Compared, type Version, type VersionDesign } from './versions';

/** Server side of versions. A version is a share made in neevv studio; its locked design is kept beside it, packed. */
type Sent = Version & { compared: Compared; total: number | null; note: string };

const FIELDS = ['createdAt', 'revoked', 'views', 'reply', 'replies', 'version', 'snapshot.studio', 'snapshot.cost', 'snapshot.note', 'snapshot.facts'];
export const sharesOf = (ownerId: string, projectId: string) => getAdminDb().collection('shares').where('ownerId', '==', ownerId).where('projectId', '==', projectId).select(...FIELDS);

export const comparedOf = (s: Pick<ShareSnapshot, 'studio' | 'cost' | 'facts'>): Compared => ({ layout: s.studio!.layout, finish: s.studio!.finish, sqft: s.studio!.sqft, facing: s.studio!.facing, cost: s.cost?.total ?? null, plot: s.facts?.find((f) => f.label === 'Plot')?.value });

/** Every version of a project, the latest first. */
export function versionsFrom(docs: { id: string; data: () => FirebaseFirestore.DocumentData }[]): Sent[] {
  const studio = docs.map((d) => ({ id: d.id, d: d.data() })).filter(({ d }) => d.snapshot?.studio);
  const no = versionNumbers(studio.map(({ id, d }) => ({ token: id, createdAt: d.createdAt, no: d.version?.no })));
  return studio.map(({ id, d }) => ({
    token: id, no: no.get(id)!, at: String(d.createdAt), request: d.version?.request ?? '', changes: d.version?.changes ?? [], key: d.version?.key ?? '', drawings: !!d.version?.design,
    live: !d.revoked, views: d.views ?? 0, replies: allReplies(d), compared: comparedOf(d.snapshot), total: d.snapshot.cost?.total ?? null, note: d.snapshot.note ?? '',
  })).sort((a, b) => b.no - a.no);
}
/** Without the parts that only the server needs. */
export const forScreen = ({ compared: _c, total: _t, note: _n, ...v }: Sent): Version => v;

const designs = () => getAdminDb().collection('shareDesigns');
export const designRef = (token: string) => designs().doc(token);
export const packDesign = (ownerId: string, d: VersionDesign) => ({ ownerId, projectId: d.projectId, packed: gzipSync(JSON.stringify(d)) });
export async function readDesign(ownerId: string, token: string): Promise<VersionDesign | null> {
  const d = (await designs().doc(token).get()).data();
  return d && d.ownerId === ownerId ? JSON.parse(gunzipSync(d.packed).toString('utf8')) : null;
}
