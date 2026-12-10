import { getDatabase } from '@qg/core';

getDatabase();

// Mantém o processo ativo até o loop de checagens ser implementado.
const timer = setInterval(() => {}, 30_000);

function shutdown() {
  clearInterval(timer);
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
