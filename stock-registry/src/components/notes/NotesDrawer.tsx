'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSession } from '@/lib/session-context';
import { userInitials } from '@/lib/users';
import type { EntityNote, NoteEntityType } from '@/lib/types';

export interface NotesTarget {
  entityType: NoteEntityType;
  entityId: string;
  entityName: string;
}

interface NotesDrawerProps extends NotesTarget {
  onClose: () => void;
  /** Called with the active note count whenever the thread changes */
  onCountChange?: (entityId: string, count: number) => void;
}

function IconPin({ filled = false }: { filled?: boolean }) {
  return (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3-1-6z" />
    </svg>
  );
}

function formatTimestamp(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export default function NotesDrawer({ entityType, entityId, entityName, onClose, onCountChange }: NotesDrawerProps) {
  const { actorId } = useSession();
  const [notes, setNotes] = useState<EntityNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const listEndRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const applyNotes = useCallback(
    (next: EntityNote[]) => {
      setNotes(next);
      onCountChange?.(entityId, next.length);
    },
    [entityId, onCountChange]
  );

  const loadNotes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/notes?entityType=${entityType}&entityId=${encodeURIComponent(entityId)}`,
        { headers: { 'x-user-id': actorId } }
      );
      if (!res.ok) throw new Error('Failed to load notes');
      applyNotes(await res.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load notes');
    } finally {
      setLoading(false);
    }
  }, [entityType, entityId, actorId, applyNotes]);

  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  // Close on Escape
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  // Keep the latest message in view
  useEffect(() => {
    if (!loading) listEndRef.current?.scrollIntoView({ block: 'end' });
  }, [loading, notes.length]);

  const handlePost = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!draft.trim() || posting) return;
    setPosting(true);
    setError(null);
    try {
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-user-id': actorId },
        body: JSON.stringify({ entityType, entityId, content: draft.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to post note');
      applyNotes([...notes, data]);
      setDraft('');
      composerRef.current?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post note');
    } finally {
      setPosting(false);
    }
  };

  const patchNote = async (note: EntityNote, changes: { content?: string; isPinned?: boolean }) => {
    setBusyId(note.id);
    setError(null);
    try {
      const res = await fetch(`/api/notes/${note.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-user-id': actorId },
        body: JSON.stringify(changes),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update note');
      applyNotes(notes.map((n) => (n.id === note.id ? data : n)));
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update note');
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveEdit = async (note: EntityNote) => {
    if (!editText.trim()) return;
    if (await patchNote(note, { content: editText.trim() })) {
      setEditingId(null);
    }
  };

  const handleDelete = async (note: EntityNote) => {
    setBusyId(note.id);
    setError(null);
    try {
      const res = await fetch(`/api/notes/${note.id}`, {
        method: 'DELETE',
        headers: { 'x-user-id': actorId },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to delete note');
      }
      applyNotes(notes.filter((n) => n.id !== note.id));
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete note');
    } finally {
      setBusyId(null);
    }
  };

  const pinned = notes.filter((n) => n.isPinned);
  const discussion = notes.filter((n) => !n.isPinned);

  const renderNote = (note: EntityNote) => {
    const isAuthor = note.authorId === actorId;
    const isEditing = editingId === note.id;
    const isBusy = busyId === note.id;

    return (
      <li
        key={note.id}
        className={`p-3 rounded-lg border ${
          note.isPinned ? 'bg-amber-50/60 border-amber-200' : 'bg-white border-gray-200'
        }`}
      >
        <div className="flex items-start gap-2.5">
          <div className="h-7 w-7 rounded-full bg-blue-600 text-white flex items-center justify-center text-[11px] font-semibold shrink-0 select-none">
            {userInitials(note.authorName)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-gray-900 truncate">
                  {note.authorName}
                  {isAuthor && <span className="ml-1 font-normal text-gray-400">(you)</span>}
                </p>
                <p className="text-[11px] text-gray-400">{formatTimestamp(note.createdAt)}</p>
              </div>

              {!isEditing && (
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => patchNote(note, { isPinned: !note.isPinned })}
                    disabled={isBusy}
                    className={`p-1 rounded transition-colors disabled:opacity-50 ${
                      note.isPinned
                        ? 'text-amber-700 hover:bg-amber-100'
                        : 'text-gray-400 hover:text-gray-700 hover:bg-gray-100'
                    }`}
                    title={note.isPinned ? 'Unpin note' : 'Pin to top'}
                    aria-label={note.isPinned ? 'Unpin note' : 'Pin note to top'}
                  >
                    <IconPin filled={note.isPinned} />
                  </button>
                  {isAuthor && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(note.id);
                        setEditText(note.content);
                        setConfirmDeleteId(null);
                      }}
                      disabled={isBusy}
                      className="p-1 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors disabled:opacity-50"
                      title="Edit note"
                      aria-label="Edit note"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                      </svg>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(confirmDeleteId === note.id ? null : note.id)}
                    disabled={isBusy}
                    className="p-1 rounded text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors disabled:opacity-50"
                    title="Delete note"
                    aria-label="Delete note"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>
              )}
            </div>

            {isEditing ? (
              <div className="mt-2 space-y-2">
                <textarea
                  rows={3}
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleSaveEdit(note);
                  }}
                  className="w-full px-2.5 py-2 text-xs border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500"
                  autoFocus
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="px-2.5 py-1 text-xs rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveEdit(note)}
                    disabled={isBusy || !editText.trim()}
                    className="px-2.5 py-1 text-xs rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50"
                  >
                    {isBusy ? 'Saving…' : 'Save'}
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-1.5 text-xs text-gray-700 whitespace-pre-wrap break-words leading-relaxed">
                {note.content}
              </p>
            )}

            {confirmDeleteId === note.id && !isEditing && (
              <div className="mt-2 p-2 rounded-md bg-red-50 border border-red-200 flex items-center justify-between gap-2">
                <span className="text-[11px] text-red-800">Move this note to the Recycle Bin?</span>
                <div className="flex gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="px-2 py-0.5 text-[11px] rounded border border-red-200 bg-white text-gray-700 hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(note)}
                    disabled={isBusy}
                    className="px-2 py-0.5 text-[11px] rounded bg-red-600 text-white font-semibold hover:bg-red-700 disabled:opacity-50"
                  >
                    {isBusy ? 'Deleting…' : 'Delete'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </li>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="notes-drawer-title">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-xs" onClick={onClose} aria-hidden="true" />

      <aside className="relative w-full max-w-md h-full bg-gray-50 shadow-2xl border-l border-gray-200 flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 bg-white border-b border-gray-200 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="notes-drawer-title" className="text-base font-bold text-gray-900">Notes</h2>
            <p className="text-xs text-gray-500 truncate" title={entityName}>
              {entityType === 'ASSET' ? 'Asset' : 'Consumable'} · {entityName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100"
            aria-label="Close notes"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Thread */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {loading ? (
            <p className="text-xs text-gray-500 text-center py-8">Loading notes…</p>
          ) : notes.length === 0 ? (
            <div className="text-center py-10 px-6">
              <p className="text-sm font-semibold text-gray-900">No notes yet</p>
              <p className="text-xs text-gray-500 mt-1">
                Ask a question or leave context for the team, e.g. why this was restocked or where it is stored.
              </p>
            </div>
          ) : (
            <>
              {pinned.length > 0 && (
                <section aria-label="Pinned notes">
                  <h3 className="px-1 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-800 flex items-center gap-1">
                    <IconPin filled /> Pinned
                  </h3>
                  <ul className="space-y-2">{pinned.map(renderNote)}</ul>
                </section>
              )}
              {discussion.length > 0 && (
                <section aria-label="Discussion">
                  {pinned.length > 0 && (
                    <h3 className="px-1 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-gray-400">
                      Discussion
                    </h3>
                  )}
                  <ul className="space-y-2">{discussion.map(renderNote)}</ul>
                </section>
              )}
            </>
          )}
          <div ref={listEndRef} />
        </div>

        {/* Composer */}
        <form onSubmit={handlePost} className="p-4 bg-white border-t border-gray-200 space-y-2">
          {error && (
            <div className="p-2 rounded-md bg-red-50 text-red-700 border border-red-200 text-xs">{error}</div>
          )}
          <textarea
            ref={composerRef}
            rows={3}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handlePost();
            }}
            placeholder="Ask a question or leave a note…"
            aria-label="New note"
            className="w-full px-3 py-2 text-xs border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 resize-none"
          />
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-gray-400">Ctrl + Enter to post · Every change is audit-logged</span>
            <button
              type="submit"
              disabled={posting || !draft.trim()}
              className="px-3 py-1.5 text-xs rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50"
            >
              {posting ? 'Posting…' : 'Post'}
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
