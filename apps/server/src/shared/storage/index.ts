import { Readable } from "node:stream";
import { GetObjectCommand, HeadBucketCommand, NoSuchKey, S3Client } from "@aws-sdk/client-s3";
import type { S3Config } from "../../config/index.ts";

const HEALTH_CHECK_TIMEOUT_MS = 3_000;

export interface StoredObjectStream {
  stream: Readable;
  contentLength?: number | undefined;
}

function isObjectNotFoundError(error: unknown): boolean {
  if (error instanceof NoSuchKey) {
    return true;
  }
  if (!error || typeof error !== "object") {
    return false;
  }
  const name = "name" in error ? error.name : undefined;
  if (name === "NoSuchBucket") {
    return false;
  }
  if (name === "NoSuchKey" || name === "NotFound") {
    return true;
  }
  if ("$metadata" in error && error.$metadata && typeof error.$metadata === "object") {
    return (error.$metadata as { httpStatusCode?: unknown }).httpStatusCode === 404;
  }
  return false;
}

export function createS3Storage(config: S3Config) {
  const client = new S3Client({
    region: config.region,
    ...(config.endpoint ? { endpoint: config.endpoint } : {}),
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  return {
    async getObjectStream(key: string): Promise<StoredObjectStream | null> {
      try {
        const response = await client.send(
          new GetObjectCommand({
            Bucket: config.bucket,
            Key: key,
          }),
        );
        if (!response.Body) {
          return null;
        }
        if (!(response.Body instanceof Readable)) {
          throw new Error("Unexpected non-Readable S3 response body");
        }
        return {
          stream: response.Body,
          contentLength: response.ContentLength,
        };
      } catch (error) {
        if (isObjectNotFoundError(error)) {
          return null;
        }
        throw error;
      }
    },

    async checkHealth(): Promise<boolean> {
      try {
        await client.send(new HeadBucketCommand({ Bucket: config.bucket }), {
          abortSignal: AbortSignal.timeout(HEALTH_CHECK_TIMEOUT_MS),
        });
        return true;
      } catch {
        return false;
      }
    },

    close(): void {
      client.destroy();
    },
  };
}

export type ObjectStorage = ReturnType<typeof createS3Storage>;
