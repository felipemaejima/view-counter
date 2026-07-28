import { DataSource } from "typeorm";
import { config } from "./config";
import { PageView } from "./entities/PageView";

export const AppDataSource = new DataSource({
  type: "postgres",
  host: config.postgres.host,
  port: config.postgres.port,
  username: config.postgres.user,
  password: config.postgres.password,
  database: config.postgres.database,
  entities: [PageView],
  // Somente para desenvolvimento: cria/atualiza o schema automaticamente.
  // Em produção, use migrations.
  synchronize: true,
  logging: ["error"],
});
