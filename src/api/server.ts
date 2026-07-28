import "reflect-metadata";
import express from "express";
import { config } from "../shared/config";
import { AppDataSource } from "../shared/data-source";
import { PageView } from "../shared/entities/PageView";
import { createRedis } from "../shared/redis";

/**
 * APP 1 — Serviço que INCREMENTA.
 *
 * O caminho quente nunca toca no Postgres: uma view vira apenas um HINCRBY
 * no Redis (operação atômica em memória). A persistência é responsabilidade
 * do worker, de forma assíncrona (eventual consistency).
 */
async function main() {
  await AppDataSource.initialize();
  const redis = createRedis();

  const app = express();
  app.use(express.json());

  // Registra uma visualização -> só Redis.
  app.post("/pages/:pageId/view", async (req, res) => {
    const { pageId } = req.params;
    const pending = await redis.hincrby(config.redisKeys.pending, pageId, 1);
    // 202 Accepted: aceitamos o evento; ainda não foi persistido no banco.
    res.status(202).json({ pageId, pending });
  });

  // Total de views = persistido (Postgres) + pendente (Redis).
  // Assim a leitura fica quase em tempo real, mesmo antes do flush do worker.
  app.get("/pages/:pageId/views", async (req, res) => {
    const { pageId } = req.params;
    const repo = AppDataSource.getRepository(PageView);

    const [row, pendingRaw] = await Promise.all([
      repo.findOne({ where: { pageId } }),
      redis.hget(config.redisKeys.pending, pageId),
    ]);

    const persisted = row ? Number(row.views) : 0;
    const pending = pendingRaw ? Number(pendingRaw) : 0;
    res.json({ pageId, persisted, pending, total: persisted + pending });
  });

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.listen(config.api.port, () => {
    console.log(`[api] escutando na porta :${config.api.port}`);
  });
}

main().catch((err) => {
  console.error("[api] erro fatal", err);
  process.exit(1);
});
