import React from 'react';
import type { ClientReply } from '@/utils/clientReply';

export const replyDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const replyTime = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/** What the client answered, for the professional: the latest answer, then the ones before it. */
export default function ClientReplyNote({ reply, className = '' }: { reply: ClientReply & { earlier?: boolean; before?: ClientReply[] }; className?: string }) {
  const before = reply.before ?? [], date = before.length ? replyTime : replyDate; // with several answers, the time tells them apart
  const said = (r: ClientReply) => r.kind === 'yes' ? 'Your client liked this plan' : 'Your client asked for a change';
  return (
    <div className={className}>
      <p><b>{reply.kind === 'yes' ? 'Your client likes this plan' : 'Your client would like a change'}</b><span className="text-studio-body">, <span className="whitespace-nowrap">{date(reply.at)}</span>{reply.earlier ? ', on an earlier link' : ''}</span></p>
      {reply.text && <p className="mt-1 whitespace-pre-line break-words">“{reply.text}”</p>}
      {before.length > 0 && (
        <div className="mt-2.5 text-studio-body">
          <p>Before that</p>
          <ul>
            {before.map((r) => (
              <li key={r.at} className="mt-1">{said(r)}, <span className="whitespace-nowrap">{date(r.at)}</span>{r.text && <span className="block whitespace-pre-line break-words">“{r.text}”</span>}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
