export const silent = new Proxy({}, { get: () => () => {} });
