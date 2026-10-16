'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { DirectoryUser, Privilege } from './types';
import { DIRECTORY_USERS, DEFAULT_ACTOR_ID } from './users';

export interface UserEffectiveAccess {
  privilege: Privilege;
  inherited: boolean;
  sourceModuleId: string;
}

interface SessionContextType {
  actorId: string;
  user: DirectoryUser;
  isSuperAdmin: boolean;
  effectiveAccess: Record<string, UserEffectiveAccess | null>;
  allUsers: DirectoryUser[];
  switchUser: (newUserId: string) => void;
  loading: boolean;
}

const SessionContext = createContext<SessionContextType | null>(null);

function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function setCookie(name: string, value: string, days = 7) {
  if (typeof document === 'undefined') return;
  const expires = new Date(Date.now() + days * 864e5).toUTCString();
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; expires=${expires}; SameSite=Lax`;
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [actorId, setActorId] = useState<string>(DEFAULT_ACTOR_ID);
  const [effectiveAccess, setEffectiveAccess] = useState<Record<string, UserEffectiveAccess | null>>({});
  const [loading, setLoading] = useState(true);

  // Initialize from cookie on mount
  useEffect(() => {
    const saved = getCookie('sr-acting-user');
    if (saved && DIRECTORY_USERS.some((u) => u.id === saved)) {
      setActorId(saved);
    } else {
      setCookie('sr-acting-user', DEFAULT_ACTOR_ID);
      setActorId(DEFAULT_ACTOR_ID);
    }
  }, []);

  const refreshSession = useCallback(async (currentId: string) => {
    try {
      const res = await fetch('/api/me', {
        headers: { 'x-user-id': currentId },
      });
      if (res.ok) {
        const data = await res.json();
        if (data.actorId && data.actorId !== currentId) {
          setActorId(data.actorId);
          setCookie('sr-acting-user', data.actorId);
        }
        setEffectiveAccess(data.effective || {});
      }
    } catch (e) {
      console.error('Failed to load session details', e);
    } finally {
      setLoading(false);
    }
  }, []);


  useEffect(() => {
    refreshSession(actorId);
  }, [actorId, refreshSession]);

  const switchUser = useCallback((newUserId: string) => {
    setCookie('sr-acting-user', newUserId);
    setActorId(newUserId);
    // Trigger quick page reload or refresh to re-evaluate server and client state
    window.location.reload();
  }, []);

  const user =
    DIRECTORY_USERS.find((u) => u.id === actorId) ||
    DIRECTORY_USERS[0];

  const isSuperAdmin = user.role === 'super_admin';

  return (
    <SessionContext.Provider
      value={{
        actorId,
        user,
        isSuperAdmin,
        effectiveAccess,
        allUsers: DIRECTORY_USERS,
        switchUser,
        loading,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): SessionContextType {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    const fallbackUser = DIRECTORY_USERS[0];
    return {
      actorId: DEFAULT_ACTOR_ID,
      user: fallbackUser,
      isSuperAdmin: true,
      effectiveAccess: {},
      allUsers: DIRECTORY_USERS,
      switchUser: () => {},
      loading: false,
    };
  }
  return ctx;
}
