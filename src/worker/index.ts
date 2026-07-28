import "reflect-metadata";
import { config } from "../shared/config";
import { AppDataSource } from "../shared/data-source";
import { createRedis, type RedisClient } from "../shared/redis";

/**
 * APP 2 — Serviço que PERSISTE (write-behind).
 *
 * Periodicamente drena os increments acumulados no Redis e os aplica no
 * Postgres com um UPSERT que SOMA os deltas. É aqui que a "eventual
 * consistency" se resolve: o banco converge para o valor real do Redis.
 */

const pendingKey = config.redisKeys.pending;

/**
 * Aplica no banco todos os deltas de um hash e depois o apaga.
 * Retorna quantas páginas foram processadas.
 */
async function persistHash(redis: RedisClient, key: string): Promise<number> {
  const counts = await redis.hgetall(key);
  const entries = Object.entries(counts);

  for (const [pageId, deltaRaw] of entries) {
    const delta = Number(deltaRaw);
    if (!delta) continue;

    // UPSERT com soma: cria a linha ou soma o delta ao valor existente.
    await AppDataSource.query(
      `INSERT INTO page_views (page_id, views, created_at, updated_at)
       VALUES ($1, $2, now(), now())
       ON CONFLICT (page_id)
       DO UPDATE SET views = page_views.views + EXCLUDED.views,
                     updated_at = now()`,
      [pageId, delta],
    );
  }

  await redis.del(key);
  return entries.length;
}

/**
 * Um ciclo de flush.
 *
 * Usamos RENAME (atômico) para "mover" o hash de pendências para uma chave
 * temporária. Qualquer HINCRBY que chegue durante a persistência cai em um
 * hash novo e não é perdido — nem contado duas vezes.
 */
async function flush(redis: RedisClient): Promise<void> {
  const exists = await redis.exists(pendingKey);
  if (!exists) return;

  const tmpKey = `${pendingKey}:flushing:${Date.now()}`;
  await redis.rename(pendingKey, tmpKey);

  const n = await persistHash(redis, tmpKey);
  if (n > 0) console.log(`[worker] flush de ${n} página(s) persistido`);
}

/**
 * Recuperação: se o worker caiu no meio de um flush, sobram chaves
 * temporárias. Reprocessa-as na inicialização para não perder dados.
 */
async function recover(redis: RedisClient): Promise<void> {
  // KEYS é O(N); ok para dev. Em produção prefira SCAN.
  const keys = await redis.keys(`${pendingKey}:flushing:*`);
  for (const key of keys) {
    const n = await persistHash(redis, key);
    console.log(`[worker] recuperadas ${n} página(s) de ${key}`);
  }
}

async function main() {
  await AppDataSource.initialize();
  const redis = createRedis();

  await recover(redis);
  console.log(`[worker] flush a cada ${config.worker.flushIntervalMs}ms`);

  let running = false;
  const timer = setInterval(async () => {
    if (running) return; // evita sobreposição de ciclos
    running = true;
    try {
      await flush(redis);
    } catch (err) {
      console.error("[worker] erro no flush", err);
    } finally {
      running = false;
    }
  }, config.worker.flushIntervalMs);

  const shutdown = async () => {
    clearInterval(timer);
    try {
      await flush(redis); // flush final antes de encerrar
    } catch (err) {
      console.error("[worker] erro no flush final", err);
    }
    await redis.quit();
    await AppDataSource.destroy();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("[worker] erro fatal", err);
  process.exit(1);
});
