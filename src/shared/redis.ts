import { Redis } from "ioredis";
import { config } from "./config";

export type RedisClient = Redis;

export function createRedis(): Redis {
  return new Redis({
    host: config.redis.host,
    port: config.redis.port,
  });
}
