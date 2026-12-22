// Adaptador da API do Storage (supabase-js, service role) para a lógica do janitor.
import type { JanitorStorage } from './janitor.ts';

type StorageError = { message?: string; status?: number; statusCode?: string | number } | null;
type Bucket = {
  copy(from: string, to: string, opts?: { destinationBucket?: string }): Promise<{ error: StorageError }>;
  download(path: string): Promise<{ data: unknown; error: StorageError }>;
  list(folder: string, opts?: { search?: string; limit?: number }): Promise<{ data: { name: string }[] | null; error: StorageError }>;
  remove(paths: string[]): Promise<{ error: StorageError }>;
};
export type StorageClient = { storage: { from(bucket: string): Bucket } };

export const isNotFound = (e: StorageError): boolean =>
  !!e &&
  (e.status === 404 || String(e.statusCode) === '404' || /not.?found|does not exist/i.test(e.message ?? ''));

const split = (path: string): [string, string] => {
  const i = path.lastIndexOf('/');
  return i < 0 ? ['', path] : [path.slice(0, i), path.slice(i + 1)];
};

export function storageAdapter(client: StorageClient): JanitorStorage {
  return {
    async copy(srcBucket, srcPath, dstBucket, dstPath) {
      const { error } = await client.storage.from(srcBucket).copy(srcPath, dstPath, { destinationBucket: dstBucket });
      if (error) throw new Error(`copy_failed:${error.message ?? 'erro'}`);
    },
    async exists(bucket, path) {
      const { error } = await client.storage.from(bucket).download(path);
      if (!error) return true;
      if (isNotFound(error)) return false;
      throw new Error(`download_failed:${error.message ?? 'erro'}`);
    },
    async listed(bucket, path) {
      const [folder, name] = split(path);
      const { data, error } = await client.storage.from(bucket).list(folder, { search: name, limit: 100 });
      if (error) throw new Error(`list_failed:${error.message ?? 'erro'}`);
      return (data ?? []).some((f) => f.name === name);
    },
    async remove(bucket, path) {
      const { error } = await client.storage.from(bucket).remove([path]);
      if (error && !isNotFound(error)) throw new Error(`remove_failed:${error.message ?? 'erro'}`);
    },
  };
}
