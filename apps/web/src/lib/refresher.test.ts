import { describe, expect, it, vi } from 'vitest';
import { createRefresher } from './refresher';

/** `load` controlado pelo teste: cada chamada fica pendente até `respond` ou `fail`. */
function controlledLoad() {
  const calls: { signal: AbortSignal; respond: (value: string) => void; fail: () => void }[] = [];
  const applied: string[] = [];
  const load = async (signal: AbortSignal) => {
    const value = await new Promise<string>((resolve, reject) => {
      calls.push({ signal, respond: resolve, fail: () => reject(new TypeError('fetch failed')) });
    });
    if (!signal.aborted) applied.push(value);
  };
  return { calls, applied, load };
}

describe('createRefresher', () => {
  it('poll não começa outra busca enquanto uma está em andamento', async () => {
    const { calls, applied, load } = controlledLoad();
    const refresher = createRefresher(load, 1_000);
    const first = refresher.poll();
    await refresher.poll();
    expect(calls).toHaveLength(1);
    calls[0].respond('a');
    await first;
    expect(applied).toEqual(['a']);
    void refresher.poll();
    expect(calls).toHaveLength(2);
  });

  it('now substitui a busca em andamento, cuja resposta é descartada mesmo se chegar depois', async () => {
    const { calls, applied, load } = controlledLoad();
    const refresher = createRefresher(load, 1_000);
    const old = refresher.poll();
    const fresh = refresher.now();
    expect(calls).toHaveLength(2);
    expect(calls[0].signal.aborted).toBe(true);
    calls[1].respond('nome novo');
    await fresh;
    calls[0].respond('nome antigo');
    await old;
    expect(applied).toEqual(['nome novo']);
  });

  it('o fim da busca substituída não libera o poll durante a nova', async () => {
    const { calls, load } = controlledLoad();
    const refresher = createRefresher(load, 1_000);
    const old = refresher.poll();
    void refresher.now();
    calls[0].fail();
    await old;
    await refresher.poll();
    expect(calls).toHaveLength(2);
  });

  it('uma falha não rejeita nem impede a próxima busca', async () => {
    const { calls, applied, load } = controlledLoad();
    const refresher = createRefresher(load, 1_000);
    const failed = refresher.now();
    calls[0].fail();
    await expect(failed).resolves.toBeUndefined();
    const next = refresher.poll();
    calls[1].respond('b');
    await next;
    expect(applied).toEqual(['b']);
  });

  it('uma busca sem resposta é cancelada no prazo', async () => {
    const { calls, load } = controlledLoad();
    void createRefresher(load, 20).now();
    await vi.waitFor(() => expect(calls[0].signal.aborted).toBe(true));
  });

  it('stop cancela a busca em andamento e ignora as próximas', async () => {
    const { calls, applied, load } = controlledLoad();
    const refresher = createRefresher(load, 1_000);
    const pending = refresher.poll();
    refresher.stop();
    calls[0].respond('a');
    await pending;
    await refresher.poll();
    await refresher.now();
    expect(calls).toHaveLength(1);
    expect(applied).toEqual([]);
  });
});
