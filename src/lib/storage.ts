import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

// Adaptador de almacenamiento privado compatible con S3 (Backblaze B2, Cloudflare R2, AWS S3, MinIO).
export interface PrivateFileStore {
  put(path: string, bytes: Uint8Array, contentType: string): Promise<void>;
  get(path: string): Promise<Uint8Array>;
  remove(path: string): Promise<void>;
}

let client: S3Client | undefined;

function bucketName(): string {
  const bucket = process.env.S3_BUCKET?.trim();
  if (!bucket) throw new Error('S3 storage environment is incomplete: S3_BUCKET is required');
  return bucket;
}

function storageClient(): S3Client {
  if (!client) {
    const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim();
    const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim();
    const region = process.env.S3_REGION?.trim() || 'auto';
    const endpoint = process.env.S3_ENDPOINT?.trim() || undefined;

    if (!accessKeyId || !secretAccessKey) {
      throw new Error('S3 storage environment is incomplete: S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY are required');
    }

    client = new S3Client({
      region,
      endpoint,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
      credentials: { accessKeyId, secretAccessKey },
      // Evita checksums CRC32 por defecto de AWS SDK v3 que algunos proveedores S3 (ej. Backblaze B2) rechazan.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }
  return client;
}

export const fileStore: PrivateFileStore = {
  async put(path, bytes, contentType) {
    await storageClient().send(
      new PutObjectCommand({
        Bucket: bucketName(),
        Key: path,
        Body: bytes,
        ContentType: contentType,
      })
    );
  },
  async get(path) {
    const response = await storageClient().send(
      new GetObjectCommand({
        Bucket: bucketName(),
        Key: path,
      })
    );
    if (!response.Body) throw new Error('File unavailable');
    return await response.Body.transformToByteArray();
  },
  async remove(path) {
    await storageClient().send(
      new DeleteObjectCommand({
        Bucket: bucketName(),
        Key: path,
      })
    );
  },
};
