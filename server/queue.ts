import { Queue, type ConnectionOptions } from "bullmq";
import Redis from "ioredis";
import type { GenerationJob, GenerationResult } from "./types";

export function createRedisConnection() {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) return null;
  const useTls = redisUrl.startsWith("rediss://");
  return new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    ...(useTls ? { tls: {} } : {})
  }) as unknown as ConnectionOptions;
}

export function createGenerationQueue() {
  const connection = createRedisConnection();
  if (!connection) return null;
  return new Queue<GenerationJob, GenerationResult, "generate-paper">("question-generation", { connection });
}
