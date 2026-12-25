import adapter from '@sveltejs/adapter-node';

export default {
  kit: {
    adapter: adapter(),
    // A entrada do servidor fica fora de `src`, mas passa pela mesma validação de tipos.
    typescript: { config: (config) => ({ ...config, include: [...config.include, '../server/origin*'] }) }
  }
};
