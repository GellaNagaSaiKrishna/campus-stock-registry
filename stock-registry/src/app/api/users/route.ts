import { NextResponse } from 'next/server';
import { DIRECTORY_USERS } from '@/lib/users';

/**
 * GET /api/users
 * Returns list of institute users from the directory stand-in.
 */
export async function GET() {
  return NextResponse.json(DIRECTORY_USERS, { status: 200 });
}
