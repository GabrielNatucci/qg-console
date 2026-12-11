import type { ParamMatcher } from '@sveltejs/kit';

/** Id positivo, sem zeros à esquerda (por exemplo, `/painel/2`). */
export const match: ParamMatcher = (param) => /^[1-9]\d{0,15}$/.test(param) && Number.isSafeInteger(Number(param));
