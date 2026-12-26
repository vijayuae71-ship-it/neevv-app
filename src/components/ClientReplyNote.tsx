import React from 'react';
import type { ClientReply } from '@/utils/clientReply';

export const replyDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** What the client answered, for the professional. */
export default function ClientReplyNote({ reply, className = '' }: { reply: ClientReply & { earlier?: boolean }; className?: string }) {
  return (
    <div className={className}>
      <p><b>{reply.kind === 'yes' ? 'Your client likes this plan' : 'Your client would like a change'}</b><span className="text-studio-body">, <span className="whitespace-nowrap">{replyDate(reply.at)}</span>{reply.earlier ? ', on an earlier link' : ''}</span></p>
      {reply.text && <p className="mt-1 whitespace-pre-line break-words">“{reply.text}”</p>}
    </div>
  );
}
