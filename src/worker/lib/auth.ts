import type { Context, Next } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { eq, and, gt } from 'drizzle-orm';
import type { UserRole } from '@shared/constants';
import { getDb, sessions, users } from '@/db';
import type { AppEnv, AuthUser } from '../types';
import { sha256Hex } from './crypto';

export const SESSION_COOKIE_NAME = 'sg_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export async function attachAuthMiddleware(c: Context<AppEnv>, next: Next) {
  c.set('user', null);
  c.set('sessionId', null);

  const rawToken = getCookie(c, SESSION_COOKIE_NAME);
  if (rawToken) {
    try {
      const tokenHash = await sha256Hex(rawToken);
      const db = getDb(c.env.DB);
      const now = new Date().toISOString();
      const rows = await db
        .select({
          sessionId: sessions.id,
          id: users.id,
          name: users.name,
          email: users.email,
          phone: users.phone,
          role: users.role,
          status: users.status,
          avatarUrl: users.avatarUrl,
        })
        .from(sessions)
        .innerJoin(users, eq(sessions.userId, users.id))
        .where(
          and(
            eq(sessions.tokenHash, tokenHash),
            gt(sessions.expiresAt, now),
            eq(users.status, 'active'),
          ),
        )
        .limit(1);

      const match = rows[0];
      if (match) {
        const user: AuthUser = {
          id: match.id,
          name: match.name,
          email: match.email,
          phone: match.phone,
          role: match.role,
          status: match.status,
          avatarUrl: match.avatarUrl,
        };
        c.set('user', user);
        c.set('sessionId', match.sessionId);
      }
    } catch {
      // Ignore invalid/expired session token lookup failures
    }
  }

  await next();
}

export function requireAuth() {
  return async (c: Context<AppEnv>, next: Next) => {
    const user = c.get('user');
    if (!user) {
      return c.json({ error: 'Authentication required' }, 401);
    }
    await next();
  };
}

export function requireRole(...allowedRoles: UserRole[]) {
  return async (c: Context<AppEnv>, next: Next) => {
    const user = c.get('user');
    if (!user) {
      return c.json({ error: 'Authentication required' }, 401);
    }
    if (!allowedRoles.includes(user.role)) {
      return c.json(
        {
          error: 'Forbidden: insufficient permissions for this action',
          requiredRoles: allowedRoles,
          currentRole: user.role,
        },
        403,
      );
    }
    await next();
  };
}

export function setSessionCookie(c: Context<AppEnv>, rawToken: string) {
  const url = new URL(c.req.url);
  const isHttps = url.protocol === 'https:';
  setCookie(c, SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: isHttps,
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(c: Context<AppEnv>) {
  const url = new URL(c.req.url);
  const isHttps = url.protocol === 'https:';
  deleteCookie(c, SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: isHttps,
    path: '/',
  });
}
