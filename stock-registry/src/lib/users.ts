import type { DirectoryUser } from './types';

/**
 * Project Group 27 Members (IITGN Stock Registry)
 */
export const DIRECTORY_USERS: DirectoryUser[] = [
  {
    id: 'usr-divyansh',
    name: 'Divyansh Sharma',
    email: 'divyansh.sharma@iitgn.ac.in',
    role: 'super_admin',
    title: 'Lead Administrator',
    department: 'Stock Registry',
  },
  {
    id: 'usr-anvit',
    name: 'Anvit Agarwal',
    email: 'anvit.agarwal@iitgn.ac.in',
    role: 'staff',
    title: 'Team Member',
    department: 'Stock Registry',
  },
  {
    id: 'usr-sai',
    name: 'GN Sai Krishna',
    email: 'sai.krishna@iitgn.ac.in',
    role: 'staff',
    title: 'Team Member',
    department: 'Stock Registry',
  },
  {
    id: 'usr-eshaan',
    name: 'Eshaan Jaiswal',
    email: 'eshaan.jaiswal@iitgn.ac.in',
    role: 'staff',
    title: 'Team Member',
    department: 'Stock Registry',
  },
];

export const DEFAULT_ACTOR_ID = 'usr-divyansh';

export function findUser(userId: string): DirectoryUser | undefined {
  return DIRECTORY_USERS.find((u) => u.id === userId);
}

export function isSuperAdmin(userId: string): boolean {
  const u = findUser(userId);
  if (u) return u.role === 'super_admin';
  return userId === 'usr-divyansh';
}

export function userDisplayName(userId: string): string {
  const u = findUser(userId);
  return u ? u.name : userId;
}

export function userInitials(nameOrId: string): string {
  const u = findUser(nameOrId);
  const name = u ? u.name : nameOrId;
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}
