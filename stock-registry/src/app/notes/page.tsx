'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useSession } from '@/lib/session-context';
import type { HandoverNote, HandoverCategory } from '@/lib/types';

const CATEGORY_META: Record<
  HandoverCategory,
  { label: string; badgeClass: string }
> = {
  HANDOVER: {
    label: 'Handover Note',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  URGENT: {
    label: 'Urgent Alert',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
  },
  FACILITY_TIP: {
    label: 'Facility Tip',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  PROCUREMENT: {
    label: 'Procurement & Vendor',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  GENERAL: {
    label: 'General Notice',
    badgeClass: 'bg-gray-100 text-gray-700 border-gray-200',
  },
};

export default function NotesLogPage() {
  const { user } = useSession();

  const [notes, setNotes] = useState<HandoverNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('ALL');

  // New Note Composer state
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newCategory, setNewCategory] = useState<HandoverCategory>('HANDOVER');
  const [newIsPinned, setNewIsPinned] = useState(false);
  const [posting, setPosting] = useState(false);

  // Edit Note Modal state
  const [editingNote, setEditingNote] = useState<HandoverNote | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editCategory, setEditCategory] = useState<HandoverCategory>('GENERAL');
  const [editIsPinned, setEditIsPinned] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  const fetchNotes = useCallback(async () => {
    try {
      const res = await fetch('/api/notes');
      if (res.ok) {
        const data = await res.json();
        setNotes(data);
      }
    } catch (e) {
      console.error('Failed to load handover notes:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNotes();
  }, [fetchNotes]);

  // Filtered notes
  const filteredNotes = useMemo(() => {
    return notes.filter((n) => {
      const matchesSearch =
        (n.title && n.title.toLowerCase().includes(search.toLowerCase())) ||
        n.content.toLowerCase().includes(search.toLowerCase()) ||
        n.authorName.toLowerCase().includes(search.toLowerCase());

      if (!matchesSearch) return false;

      if (activeCategory === 'PINNED') return n.isPinned;
      if (activeCategory !== 'ALL') return n.category === activeCategory;

      return true;
    });
  }, [notes, search, activeCategory]);

  // Post New Note
  const handlePostNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;

    setPosting(true);
    try {
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authorName: user.name,
          authorId: user.id,
          title: newTitle.trim() || undefined,
          content: newContent.trim(),
          category: newCategory,
          isPinned: newIsPinned,
        }),
      });

      if (res.ok) {
        setNewTitle('');
        setNewContent('');
        setNewIsPinned(false);
        await fetchNotes();
      } else {
        alert('Failed to post note.');
      }
    } catch (err) {
      console.error(err);
      alert('Error posting note.');
    } finally {
      setPosting(false);
    }
  };

  // Toggle Pin
  const handleTogglePin = async (note: HandoverNote) => {
    try {
      const res = await fetch(`/api/notes/${note.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isPinned: !note.isPinned,
          performedBy: user.name,
        }),
      });
      if (res.ok) await fetchNotes();
    } catch (err) {
      console.error('Error toggling pin:', err);
    }
  };

  // Delete Note (Soft-delete to 30-day Recycle Bin)
  const handleDeleteNote = async (note: HandoverNote) => {
    if (!confirm(`Move note "${note.title || note.content.slice(0, 30)}" to the Recycle Bin? (Binned for 30 days before auto-purge)`)) return;
    try {
      const res = await fetch(`/api/notes/${note.id}?performedBy=${encodeURIComponent(user.name)}`, {
        method: 'DELETE',
      });
      if (res.ok) await fetchNotes();
    } catch (err) {
      console.error('Error deleting note:', err);
    }
  };

  // Open Edit Modal
  const openEditModal = (note: HandoverNote) => {
    setEditingNote(note);
    setEditTitle(note.title || '');
    setEditContent(note.content);
    setEditCategory(note.category);
    setEditIsPinned(note.isPinned);
  };

  // Submit Edit
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNote || !editContent.trim()) return;

    setSavingEdit(true);
    try {
      const res = await fetch(`/api/notes/${editingNote.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editTitle.trim() || undefined,
          content: editContent.trim(),
          category: editCategory,
          isPinned: editIsPinned,
          performedBy: user.name,
        }),
      });

      if (res.ok) {
        setEditingNote(null);
        await fetchNotes();
      } else {
        alert('Failed to update note.');
      }
    } catch (err) {
      console.error(err);
      alert('Error updating note.');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-gray-900">
              Institutional Notes Log &amp; Handover
            </h1>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Chat-style board for institutional memory, handover instructions for incoming staff, and team notices.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-500 font-medium">Posting as:</span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 text-blue-800 border border-blue-200 text-xs font-semibold">
            <span className="w-2 h-2 rounded-full bg-blue-600"></span>
            {user.name}
          </span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Category Pills */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {[
            { id: 'ALL', label: `All Notes (${notes.length})` },
            { id: 'PINNED', label: `Pinned (${notes.filter((n) => n.isPinned).length})` },
            { id: 'HANDOVER', label: `Handover` },
            { id: 'URGENT', label: `Urgent` },
            { id: 'FACILITY_TIP', label: `Tips` },
            { id: 'PROCUREMENT', label: `Procurement` },
          ].map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                activeCategory === cat.id
                  ? 'bg-blue-600 text-white font-semibold shadow-2xs'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="relative">
          <input
            type="text"
            placeholder="Search notes, tips, author…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full md:w-64 pl-9 pr-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          />
          <svg
            className="w-4 h-4 text-gray-400 absolute left-3 top-2 pointer-events-none"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </div>
      </div>

      {/* CHAT FEED / NOTE MESSAGES CONTAINER */}
      <div className="space-y-4">
        {loading ? (
          <div className="p-12 text-center text-xs text-gray-500 bg-white rounded-xl border border-gray-200">
            Loading notes log…
          </div>
        ) : filteredNotes.length === 0 ? (
          <div className="p-12 text-center bg-white rounded-xl border border-gray-200">
            <p className="font-bold text-sm text-gray-900">No notes found</p>
            <p className="text-xs text-gray-500 mt-1">
              Be the first to post a handover tip or institutional notice below.
            </p>
          </div>
        ) : (
          filteredNotes.map((note) => {
            const meta = CATEGORY_META[note.category] || CATEGORY_META.GENERAL;
            const isMyNote = note.authorName === user.name;

            return (
              <article
                key={note.id}
                className={`p-5 rounded-xl border shadow-xs transition-all ${
                  note.isPinned
                    ? 'bg-amber-50/40 border-amber-300 ring-1 ring-amber-200'
                    : 'bg-white border-gray-200 hover:border-gray-300'
                }`}
              >
                {/* Note Header */}
                <div className="flex items-start justify-between gap-3 mb-2.5">
                  <div className="flex items-center gap-3">
                    {/* Author Avatar */}
                    <div className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-xs shrink-0 select-none shadow-2xs">
                      {note.authorName
                        .split(' ')
                        .map((n) => n[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-gray-900">{note.authorName}</span>
                        {isMyNote && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-blue-100 text-blue-700 font-semibold">
                            You
                          </span>
                        )}
                        <span className="text-[11px] text-gray-400">·</span>
                        <span className="text-[11px] text-gray-500">
                          {new Date(note.createdAt).toLocaleString('en-IN', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </span>
                      </div>
                      {note.title && (
                        <h3 className="font-bold text-sm text-gray-900 mt-0.5">{note.title}</h3>
                      )}
                    </div>
                  </div>

                  {/* Badges & Actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${meta.badgeClass}`}>
                      <span>{meta.label}</span>
                    </span>

                    {/* Pin button */}
                    <button
                      type="button"
                      onClick={() => handleTogglePin(note)}
                      className={`p-1.5 rounded-md text-xs border transition-colors ${
                        note.isPinned
                          ? 'bg-amber-100 text-amber-800 border-amber-300'
                          : 'bg-gray-50 text-gray-400 border-gray-200 hover:text-gray-700'
                      }`}
                      title={note.isPinned ? 'Unpin from top' : 'Pin to top of feed'}
                      aria-label={note.isPinned ? 'Unpin note' : 'Pin note'}
                    >
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill={note.isPinned ? "currentColor" : "none"} stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 17v5m-4-9l1.5-1.5V5a1 1 0 011-1h3a1 1 0 011 1v6.5L16 13H8z" />
                      </svg>
                    </button>

                    {/* Edit button */}
                    <button
                      type="button"
                      onClick={() => openEditModal(note)}
                      className="p-1.5 rounded-md text-xs border bg-gray-50 text-gray-500 hover:text-blue-600 border-gray-200 hover:bg-gray-100 transition-colors"
                      title="Edit note"
                      aria-label="Edit note"
                    >
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                      </svg>
                    </button>

                    {/* Delete button */}
                    <button
                      type="button"
                      onClick={() => handleDeleteNote(note)}
                      className="p-1.5 rounded-md text-xs border bg-gray-50 text-gray-500 hover:text-red-600 border-gray-200 hover:bg-gray-100 transition-colors"
                      title="Delete note"
                      aria-label="Delete note"
                    >
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                      </svg>
                    </button>
                  </div>
                </div>

                {/* Note Body */}
                <div className="text-xs text-gray-700 leading-relaxed pl-11 whitespace-pre-wrap">
                  {note.content}
                </div>

                {note.updatedAt && note.updatedAt !== note.createdAt && (
                  <p className="text-[10px] text-gray-400 italic mt-2 pl-11">
                    (Edited on {new Date(note.updatedAt).toLocaleDateString('en-IN')})
                  </p>
                )}
              </article>
            );
          })
        )}
      </div>

      {/* CHAT COMPOSER DOCK (Bottom Input Box) */}
      <section className="bg-white rounded-xl border border-gray-300 p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b pb-2.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
            <span>Compose New Note or Handover Tip</span>
          </h2>
          <span className="text-[11px] text-gray-400">
            Visible to all incoming and current subsystem operators
          </span>
        </div>

        <form onSubmit={handlePostNote} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Category Selector */}
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Category</label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as HandoverCategory)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs bg-white focus:ring-2 focus:ring-blue-500"
              >
                <option value="HANDOVER">Handover Note</option>
                <option value="URGENT">Urgent / Safety Alert</option>
                <option value="FACILITY_TIP">Facility &amp; Equipment Tip</option>
                <option value="PROCUREMENT">Procurement &amp; Supplier Contact</option>
                <option value="GENERAL">General Notice</option>
              </select>
            </div>

            {/* Optional Title */}
            <div className="sm:col-span-2">
              <label className="block font-semibold text-gray-700 mb-1">
                Subject / Title <span className="font-normal text-gray-400">(Optional)</span>
              </label>
              <input
                type="text"
                placeholder="e.g. Paint Supplier Contact for Block 4, or Hydraulic Jack Maintenance Tip"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Main Content Area */}
          <div>
            <label className="block font-semibold text-gray-700 mb-1">Message Content</label>
            <textarea
              rows={3}
              required
              placeholder="Write what anyone taking over your role or working in the registry should know (e.g. key contacts, recurring quirks, storage procedures)..."
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 leading-relaxed"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-gray-700">
              <input
                type="checkbox"
                checked={newIsPinned}
                onChange={(e) => setNewIsPinned(e.target.checked)}
                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="font-medium">Pin this note to top of feed</span>
            </label>

            <button
              type="submit"
              disabled={posting || !newContent.trim()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-sm transition-colors disabled:opacity-50"
            >
              <span>{posting ? 'Posting…' : 'Post to Notes Log'}</span>
              <span>&rarr;</span>
            </button>
          </div>
        </form>
      </section>

      {/* EDIT NOTE MODAL */}
      {editingNote && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl shadow-2xl border bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-bold text-gray-900">Edit Note</h3>
              <button
                type="button"
                onClick={() => setEditingNote(null)}
                className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100"
                aria-label="Close"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Category</label>
                <select
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value as HandoverCategory)}
                  className="w-full px-3 py-2 border rounded-md"
                >
                  <option value="HANDOVER">Handover Note</option>
                  <option value="URGENT">Urgent / Safety Alert</option>
                  <option value="FACILITY_TIP">Facility &amp; Equipment Tip</option>
                  <option value="PROCUREMENT">Procurement &amp; Supplier Contact</option>
                  <option value="GENERAL">General Notice</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Subject / Title</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3 py-2 border rounded-md"
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Content</label>
                <textarea
                  rows={4}
                  required
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  className="w-full px-3 py-2 border rounded-md"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="edit-pin"
                  checked={editIsPinned}
                  onChange={(e) => setEditIsPinned(e.target.checked)}
                  className="rounded border-gray-300 text-blue-600"
                />
                <label htmlFor="edit-pin" className="font-medium text-gray-700 cursor-pointer">
                  Pin this note to top
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setEditingNote(null)}
                  className="px-4 py-2 border rounded-md text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 bg-blue-600 text-white rounded-md font-semibold hover:bg-blue-700"
                >
                  {savingEdit ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

