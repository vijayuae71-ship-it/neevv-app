import React from 'react';
import type { VersionReply } from '@/utils/clientReply';
import { versionTime } from '@/utils/versions';

/** What the client answered, for the professional: the latest answer, then the ones before it. */
export default function ClientReplyNote({ reply, className = '' }: { reply: VersionReply & { earlier?: boolean; before?: VersionReply[]; unsigned?: number }; className?: string }) {
  const before = reply.before ?? [], on = (r: VersionReply) => (r.version ? `, about version ${r.version}` : '');
  const said = (r: VersionReply) => r.kind === 'signed' ? `Signed by ${r.name}` : r.kind === 'yes' ? 'Your client liked this plan' : 'Your client asked for a change';
  return (
    <div className={className}>
      <p className="break-words"><b>{reply.kind === 'signed' ? `Signed by ${reply.name}` : reply.kind === 'yes' ? 'Your client likes this plan' : 'Your client would like a change'}</b><span className="text-studio-body">, <span className="whitespace-nowrap">{versionTime(reply.at)}</span>{on(reply)}</span></p>
      {reply.text && <p className="mt-1 whitespace-pre-line break-words">“{reply.text}”</p>}
      {reply.unsigned && <p className="mt-1 font-semibold">Version {reply.unsigned} is not signed yet.</p>}
      {before.length > 0 && (
        <div className="mt-2.5 text-studio-body">
          <p>Before that</p>
          <ul>
            {before.map((r) => (
              <li key={r.at} className="mt-1">{said(r)}, <span className="whitespace-nowrap">{versionTime(r.at)}</span>{on(r)}{r.text && <span className="block whitespace-pre-line break-words">“{r.text}”</span>}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
