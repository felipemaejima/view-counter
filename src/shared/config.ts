/**
 * Configuração centralizada, lida de variáveis de ambiente.
 * Compartilhada entre a `api` e o `worker`.
 */
export const config = {
  postgres: {
    host: process.env.POSTGRES_HOST ?? "localhost",
    port: Number(process.env.POSTGRES_PORT ?? 5432),
    user: process.env.POSTGRES_USER ?? "viewcounter",
    password: process.env.POSTGRES_PASSWORD ?? "viewcounter",
    database: process.env.POSTGRES_DB ?? "viewcounter",
  },
  redis: {
    host: process.env.REDIS_HOST ?? "localhost",
    port: Number(process.env.REDIS_PORT ?? 6379),
  },
  api: {
    port: Number(process.env.API_PORT ?? 3000),
  },
  worker: {
    flushIntervalMs: Number(process.env.FLUSH_INTERVAL_MS ?? 5000),
  },
  redisKeys: {
    // Hash Redis: campo = pageId, valor = increments pendentes ainda não persistidos.
    pending: "views:pending",
  },
} as const;
