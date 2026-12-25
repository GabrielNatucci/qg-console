import { deleteSession, getDatabase } from '@qg/core';
import { redirect } from '@sveltejs/kit';
import { clearSessionCookie, sessionCookieName } from '$lib/server/security';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = ({ cookies, url }) => {
  const token = cookies.get(sessionCookieName(url));
  if (token) deleteSession(getDatabase(), token);
  clearSessionCookie(cookies, url);
  redirect(303, '/');
};
