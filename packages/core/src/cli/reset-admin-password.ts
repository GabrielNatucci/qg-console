// Gera uma nova senha para o admin e encerra todas as sessões.
// Uso no Compose: docker compose exec web node packages/core/dist/cli/reset-admin-password.js
import { closeDatabase, generatePassword, getDatabase, setAdminPassword } from '../index.js';

try {
  const password = generatePassword();
  await setAdminPassword(getDatabase(), password);
  console.log(`Nova senha do admin: ${password}`);
  console.log('Todas as sessões foram encerradas.');
} catch (error) {
  console.error(`Não foi possível redefinir a senha do admin: ${(error as Error).message}`);
  process.exitCode = 1;
} finally {
  closeDatabase();
}
