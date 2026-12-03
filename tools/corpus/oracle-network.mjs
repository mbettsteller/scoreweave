import { appendFileSync } from 'node:fs';

// The real Web Audio module overrides the identity samples stub in the upstream suite.
// Resolve the pinned suites' GitHub map requests without querying the network.
globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input);
  const method = options?.method ?? (input instanceof Request ? input.method : 'GET');
  if (method !== 'GET' || url.origin !== 'https://raw.githubusercontent.com' || !url.pathname.endsWith('/strudel.json')) {
    throw new Error(`Unexpected upstream oracle fetch: ${method} ${url.href}`);
  }
  appendFileSync(process.env.SCOREWEAVE_ORACLE_REQUEST_LOG, `${url.href}\n`);
  return Response.json({});
};
