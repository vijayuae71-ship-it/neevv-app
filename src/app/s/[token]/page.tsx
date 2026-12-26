import { cache } from 'react';
import type { Metadata } from 'next';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import type { ShareSnapshot } from '@/utils/shareSnapshot';
import type { ClientReply } from '@/utils/clientReply';
import ShareCompare from '@/components/ShareCompare';
import StudioClientPage, { type ClientVersion } from '@/components/StudioClientPage';
import type { SealedSignoff } from '@/utils/signoff';
import { sealedSignoff, sharesOf, versionsFrom } from '@/utils/versionStore';

export const dynamic = 'force-dynamic';

type Loaded = { gone: boolean; snapshot: ShareSnapshot; reply: ClientReply | null; version: ClientVersion | null; signoff: SealedSignoff | null };
/** Read once for the page and its title. A link that was stopped keeps only its look. */
const load = cache(async (token: string): Promise<Loaded | null> => {
  if (!/^[A-Za-z0-9_-]{16,32}$/.test(token)) return null;
  try {
    const d = (await getAdminDb().collection('shares').doc(token).get()).data();
    if (!d) return null;
    let version: ClientVersion | null = null;
    if (d.snapshot?.studio && !d.revoked) {
      const all = versionsFrom((await sharesOf(d.ownerId, d.projectId).get()).docs), own = all.find((v) => v.token === token)!;
      version = { no: own.no, at: own.at, request: own.request, changes: own.changes, others: all.filter((v) => v.live && v.token !== token).map((v) => ({ no: v.no, at: v.at, token: v.token })) };
    }
    return { gone: !!d.revoked, snapshot: d.snapshot, reply: d.reply ?? null, version, signoff: version ? sealedSignoff(d) : null };
  } catch { return null; }
});

export async function generateMetadata({ params }: { params: { token: string } }): Promise<Metadata> {
  const robots = { index: false, follow: false }, d = await load(params.token);
  if (!d?.snapshot?.studio) return { title: 'Your home design', robots };
  if (d.gone) return { title: 'Link no longer available', description: '', robots, openGraph: { title: 'Link no longer available' }, twitter: { card: 'summary', title: 'Link no longer available' } };
  // the preview a chat app shows is about this home and its architect, not about neevv
  const title = d.snapshot.title, description = d.snapshot.pro ? `The plan and cost from ${d.snapshot.pro.businessName}` : 'The plan and what it should cost';
  return { title, description, robots, openGraph: { title, description, type: 'website' }, twitter: { card: 'summary', title, description } };
}

const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');

export default async function SharePage({ params }: { params: { token: string } }) {
  const d = await load(params.token);
  const s = d && !d.gone ? d.snapshot : null;
  if (s) getAdminDb().collection('shares').doc(params.token).update({ views: FieldValue.increment(1), lastViewedAt: new Date().toISOString() }).catch(() => undefined);
  if (s?.studio && d?.version) return <StudioClientPage key={params.token} version={d.version} token={params.token} snapshot={{ ...s, studio: s.studio, planSvg: '', rooms: [] }} reply={d.reply} signoff={d.signoff} />;
  if (!s) {
    const studio = !!d?.snapshot?.studio;
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
        <h1 className="text-2xl font-bold">This link is no longer available</h1>
        <p className="text-gray-600">The person who sent it may have stopped sharing. Ask them for a new link.</p>
        {!studio && <a href="https://neevv.in" className="mt-2 rounded-lg bg-[#3f6a4c] px-5 py-3 text-sm font-semibold text-white">Visit neevv.in</a>}
      </main>
    );
  }
  const colour = s.pro?.colour ?? '#3f6a4c';
  const phone = s.pro?.phone ?? '';
  const planUri = s.planSvg ? 'data:image/svg+xml;base64,' + Buffer.from(s.planSvg).toString('base64') : '';
  const wa = phone ? `https://wa.me/91${phone}?text=${encodeURIComponent(`Hi ${s.pro?.businessName ?? ''}, I saw the design you shared (${s.title}). I would like to talk about it.`)}` : '';
  return (
    <div className="min-h-screen bg-sand text-gray-900">
      <header className="border-b border-gray-200 bg-sand">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-4">
          {s.pro?.logo && /* eslint-disable-next-line @next/next/no-img-element */ <img src={s.pro.logo} alt="" className="h-12 w-12 rounded-lg object-contain" />}
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-extrabold leading-tight" style={{ color: colour }}>{s.pro?.businessName ?? 'Home design'}</p>
            <p className="truncate text-sm text-gray-500">{s.pro ? [s.pro.role, s.pro.city].filter(Boolean).join(' · ') : 'Shared with you'}</p>
          </div>
          {wa && <a href={wa} className="rounded-lg px-4 py-2.5 text-sm font-semibold text-white" style={{ backgroundColor: colour }}>WhatsApp</a>}
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-8 px-4 py-8">
        <section>
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight">{s.title}</h1>
          {s.pro?.tagline && <p className="mt-1 text-gray-600">{s.pro.tagline}</p>}
          <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {s.facts.map(f => (
              <div key={f.label} className="rounded-xl border border-gray-200 bg-white p-3">
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{f.label}</dt>
                <dd className="mt-0.5 text-sm font-bold">{f.value}</dd>
              </div>
            ))}
          </dl>
          {s.note && (
            <figure className="mt-6 border-l-2 pl-4" style={{ borderColor: colour }}>
              <blockquote className="whitespace-pre-line text-lg">{s.note}</blockquote>
              {(s.pro?.personName || s.pro?.businessName) && <figcaption className="mt-1 text-sm text-gray-600">{[s.pro.personName, s.pro.businessName].filter(Boolean).join(', ')}</figcaption>}
            </figure>
          )}
        </section>

        {planUri && (
          <section className="space-y-3">
            <h2 className="text-xl font-bold">Ground floor plan</h2>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={planUri} alt="Ground floor plan" className="w-full rounded-2xl border border-gray-200 bg-white" />
            {s.rooms.length > 0 && (
              <ul className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                {s.rooms.map((r, i) => <li key={i} className="flex justify-between border-b border-gray-100 py-1.5"><span>{r.name}</span><span className="text-gray-500">{r.area}</span></li>)}
              </ul>
            )}
          </section>
        )}

        {s.pictures.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-xl font-bold">Room pictures</h2>
            {s.pictures.map(p => (
              <figure key={p.id} className="space-y-2">
                <ShareCompare before={`/api/share-image?t=${params.token}&id=${p.beforeId}`} after={`/api/share-image?t=${params.token}&id=${p.id}`} label={p.room} />
                <figcaption className="text-sm font-semibold">{p.room} <span className="font-normal text-gray-500">· {p.style}</span></figcaption>
              </figure>
            ))}
            <p className="text-xs text-gray-500">These are AI pictures that show a look. Real materials, colours and sizes will differ.</p>
          </section>
        )}

        {s.cost && (
          <section className="space-y-3">
            <h2 className="text-xl font-bold">Indicative cost</h2>
            <div className="rounded-2xl border border-gray-200 bg-white p-5">
              <p className="text-3xl font-extrabold" style={{ color: colour }}>{inr(s.cost.total)}</p>
              {s.cost.perSqFt > 0 && <p className="text-sm text-gray-500">about {inr(s.cost.perSqFt)} per sq ft</p>}
              <ul className="mt-4 divide-y divide-gray-100 text-sm">
                {s.cost.lines.map(l => <li key={l.label} className="flex justify-between py-2"><span>{l.label}</span><span className="font-semibold">{inr(l.amount)}</span></li>)}
              </ul>
            </div>
            <p className="text-xs text-gray-500">An early estimate to start the conversation. Final cost depends on site, specifications and quotes.</p>
          </section>
        )}

        {s.pro && (
          <section className="rounded-2xl p-5 text-white" style={{ backgroundColor: colour }}>
            <h2 className="text-xl font-bold">Let us talk about your home</h2>
            <p className="mt-1 text-sm opacity-90">{s.pro.businessName}{s.pro.city ? `, ${s.pro.city}` : ''}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {wa && <a href={wa} className="rounded-lg bg-white px-4 py-2.5 text-sm font-semibold" style={{ color: colour }}>Message on WhatsApp</a>}
              {phone && <a href={`tel:+91${phone}`} className="rounded-lg border border-white/70 px-4 py-2.5 text-sm font-semibold">Call {phone}</a>}
              {s.pro.email && <a href={`mailto:${s.pro.email}`} className="rounded-lg border border-white/70 px-4 py-2.5 text-sm font-semibold">Email</a>}
            </div>
          </section>
        )}

        <p className="text-xs text-gray-500">This is a preliminary design for discussion. It must be checked by a licensed professional and your local authority before building.</p>
      </main>

      <footer className="border-t border-gray-200 bg-sand py-6 text-center text-sm text-gray-500">
        Made with <a href="https://neevv.in" className="font-semibold text-gray-800 underline">neevv</a>. Plan your own home free at neevv.in
      </footer>
    </div>
  );
}
