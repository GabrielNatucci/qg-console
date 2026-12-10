import { getDatabase } from '@qg/core';

export function GET() {
  getDatabase().prepare('SELECT 1').get();
  return new Response('ok');
}
