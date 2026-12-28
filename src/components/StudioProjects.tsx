'use client';

import React, { useState } from 'react';
import { cityToday, studioProjectName } from '@/utils/projectName';
import { formatCostRange } from '@/utils/projectEstimate';
import type { ProjectReply } from '@/utils/clientReply';
import ClientReplyNote from './ClientReplyNote';
import { formatRelativeDate, getDimensionsLabel, getProjectTypeLabel, type SavedProject } from './Dashboard';

interface Props {
  projects: SavedProject[];
  replies: ProjectReply[];
  deletingId: string | null;
  onOpen: (p: SavedProject) => void;
  onShare: (p: { id: string; name: string }) => void;
  onDelete: (id: string) => void;
}

const nameOf = (p: SavedProject) => p.requirements || p.toolBrief?.office ? studioProjectName(p.mode === 'office_design' ? p.toolBrief?.office ?? p.requirements : p.requirements, p.mode) : (p.name && !p.name.includes('[object') ? p.name : 'Untitled project');
const stageOf = (p: SavedProject) =>
  p.drawingsGenerated ? { label: `${p.drawingsGenerated} drawing${p.drawingsGenerated === 1 ? '' : 's'}`, done: true }
    : p.selectedLayout ? { label: 'Layout chosen', done: true }
    : p.step === 'layouts' ? { label: 'Comparing layouts', done: false }
    : { label: 'Brief', done: false };

/** Every client project on one list: a row each on a laptop, stacked on a phone. */
export default function StudioProjects({ projects, replies, deletingId, onOpen, onShare, onDelete }: Props) {
  const [find, setFind] = useState('');
  const words = find.trim().toLowerCase();
  const shown = projects.filter((p) => !words || `${nameOf(p)} ${cityToday(p.requirements?.city)} ${getProjectTypeLabel(p.mode)}`.toLowerCase().includes(words));
  return (
    <div>
      {projects.length > 5 && (
        <input type="search" aria-label="Search projects" placeholder="Search by project or city" value={find} onChange={(e) => setFind(e.target.value)}
          className="my-5 h-[46px] w-full max-w-sm rounded-none border-0 border-b-[1.5px] border-studio-ink bg-transparent px-1 text-[17px]" />
      )}
      <ul className="divide-y divide-studio-line">
        {shown.map((p) => {
          const stage = stageOf(p);
          const cost = p.mode === 'office_design' ? p.toolBrief?.officeTotal : p.boq?.totalCost;
          const reply = replies.find((q) => q.projectId === p.id);
          return (
            <li key={p.id} className="grid gap-x-5 gap-y-2 py-5 lg:grid-cols-[minmax(0,1.5fr)_9.5rem_10rem_15.5rem] lg:items-center">
              <div className="min-w-0">
                <button className="block max-w-full truncate text-left text-[19px] font-bold text-studio-ink hover:text-studio-brand" onClick={() => onOpen(p)}>{nameOf(p)}</button>
                <p className="mt-0.5 text-[15px] text-studio-body">{[getProjectTypeLabel(p.mode), getDimensionsLabel(p), cityToday(p.requirements?.city)].filter((x) => x && x !== '—').join(', ')}</p>
              </div>
              <div className="flex items-center justify-between gap-3 lg:block">
                <span className={`whitespace-nowrap text-[15px] ${stage.done ? 'font-bold' : 'font-medium'}`}>{stage.label}</span>
                <span className="text-[15px] text-studio-body lg:block">{formatRelativeDate(p.updatedAt || p.createdAt)}</span>
              </div>
              <div className={`text-[17px] font-bold ${cost ? 'text-studio-ink' : 'hidden !text-[15px] text-studio-body lg:block lg:!font-normal'}`}>{cost ? formatCostRange(cost) : 'No cost yet'}</div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[15px] font-semibold">
                <button className="min-h-11 bg-studio-brand px-5 text-white hover:bg-studio-ink" onClick={() => onOpen(p)}>Open</button>
                {p.selectedLayout && p.requirements && <button className="min-h-11 underline underline-offset-4 hover:text-studio-brand" onClick={() => onShare({ id: p.id, name: nameOf(p) })}>Share</button>}
                <button className="min-h-11 text-red-700 underline underline-offset-4 disabled:opacity-60" disabled={deletingId === p.id} aria-label={`Delete ${nameOf(p)}`}
                  onClick={() => { if (window.confirm(`Delete "${nameOf(p)}"? This cannot be undone.${reply && [reply, ...reply.before].some((x) => x.kind === 'signed') ? ' Your client has signed a version of it. Download the sign-off sheet first.' : ''}`)) onDelete(p.id); }}>{deletingId === p.id ? 'Deleting…' : 'Delete'}</button>
              </div>
              {reply && <ClientReplyNote reply={reply} className="border-t border-studio-line pt-2.5 text-[15px] lg:col-span-4" />}
            </li>
          );
        })}
        {shown.length === 0 && <li className="py-6 text-studio-body">No project matches “{find}”.</li>}
      </ul>
    </div>
  );
}
