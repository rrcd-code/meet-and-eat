// Testes da lógica do storage-janitor (D-21 §5.1, US-71) com Storage e banco falsos (dados sintéticos).
//   node --experimental-strip-types --test supabase/functions/_shared/janitor.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runJanitor, safeEqual, type Job, type JanitorDb, type JanitorStorage } from './janitor.ts';
import { isNotFound, storageAdapter, type StorageClient } from './storage-adapter.ts';

class FakeStorage implements JanitorStorage {
  files = new Set<string>();
  failCopy = false;
  failRemove = false;
  ghostAfterRemove = false; // simula remoção que responde OK mas o arquivo continua
  constructor(files: string[] = []) {
    for (const f of files) this.files.add(f);
  }
  async copy(sb: string, sp: string, db: string, dp: string) {
    if (this.failCopy) throw new Error('storage 503');
    if (!this.files.has(`${sb}:${sp}`)) throw new Error('copy_failed:Object not found');
    this.files.add(`${db}:${dp}`);
  }
  async exists(b: string, p: string) {
    return this.files.has(`${b}:${p}`);
  }
  async listed(b: string, p: string) {
    return this.files.has(`${b}:${p}`);
  }
  async remove(b: string, p: string) {
    if (this.failRemove) throw new Error('remove_failed:503');
    if (!this.ghostAfterRemove) this.files.delete(`${b}:${p}`);
  }
}

class FakeDb implements JanitorDb {
  calls: { id: number; ok: boolean; error?: string; final?: boolean }[] = [];
  beats = 0;
  jobs: Job[];
  constructor(jobs: Job[]) {
    this.jobs = jobs;
  }
  async claim() {
    return this.jobs;
  }
  async complete(id: number, ok: boolean, error?: string, final?: boolean) {
    this.calls.push({ id, ok, error, final });
    if (ok) return 'feito';
    return final ? 'falhou' : 'pendente';
  }
  async heartbeat() {
    this.beats++;
  }
}

const copyJob = (id: number, path = 'final/u/a.m4a', dest = `audio/r${id}/c.m4a`): Job => ({
  job_id: id,
  op: 'copy_to_evidence',
  bucket: 'profile-audio',
  path,
  dest_bucket: 'report-evidence',
  dest_path: dest,
  attempts: 1,
  pending_copies: [],
});
const deleteJob = (id: number, bucket: string, path: string, pending: Job[] = []): Job => ({
  job_id: id,
  op: 'delete',
  bucket,
  path,
  dest_bucket: null,
  dest_path: null,
  attempts: 1,
  pending_copies: pending.map((p) => ({ job_id: p.job_id, dest_bucket: p.dest_bucket!, dest_path: p.dest_path! })),
});

test('cópia: copia, confere o destino e marca feito', async () => {
  const s = new FakeStorage(['profile-audio:final/u/a.m4a']);
  const db = new FakeDb([copyJob(1)]);
  const r = await runJanitor(db, s);
  assert.deepEqual(db.calls, [{ id: 1, ok: true, error: undefined, final: undefined }]);
  assert.ok(s.files.has('report-evidence:audio/r1/c.m4a'));
  assert.equal(r.done, 1);
  assert.equal(db.beats, 1, 'registra a execução');
});

test('cópia com Storage fora: falha não definitiva (o banco reagenda com espera ≤ 2 h)', async () => {
  const s = new FakeStorage(['profile-audio:final/u/a.m4a']);
  s.failCopy = true;
  const db = new FakeDb([copyJob(1)]);
  const r = await runJanitor(db, s);
  assert.equal(db.calls[0].ok, false);
  assert.equal(db.calls[0].final, undefined);
  assert.match(db.calls[0].error ?? '', /storage 503/);
  assert.equal(r.retry, 1);
});

test('cópia já feita antes (idempotente) conta como feito sem copiar de novo', async () => {
  const s = new FakeStorage(['report-evidence:audio/r1/c.m4a']);
  const db = new FakeDb([copyJob(1)]);
  await runJanitor(db, s);
  assert.equal(db.calls[0].ok, true);
});

test('exclusão: apaga e só marca feito com download 404 + listagem vazia', async () => {
  const s = new FakeStorage(['report-evidence:audio/r1/c.m4a']);
  const db = new FakeDb([deleteJob(2, 'report-evidence', 'audio/r1/c.m4a')]);
  await runJanitor(db, s);
  assert.equal(db.calls[0].ok, true);
  assert.equal(s.files.size, 0);
});

test('exclusão que "deu certo" mas o arquivo continua: não marca feito', async () => {
  const s = new FakeStorage(['report-evidence:audio/r1/c.m4a']);
  s.ghostAfterRemove = true;
  const db = new FakeDb([deleteJob(2, 'report-evidence', 'audio/r1/c.m4a')]);
  await runJanitor(db, s);
  assert.equal(db.calls[0].ok, false);
  assert.match(db.calls[0].error ?? '', /delete_not_verified/);
});

test('apagar o que já não existe é feito (idempotente)', async () => {
  const db = new FakeDb([deleteJob(3, 'profile-audio', 'staging/u/x.m4a')]);
  await runJanitor(db, new FakeStorage());
  assert.equal(db.calls[0].ok, true);
});

test('exclusão do original com cópia pendente: uma tentativa (definitiva) e apaga de qualquer jeito', async () => {
  const s = new FakeStorage(['profile-audio:final/u/a.m4a']);
  s.failCopy = true;
  const pending = copyJob(10);
  const db = new FakeDb([deleteJob(4, 'profile-audio', 'final/u/a.m4a', [pending])]);
  await runJanitor(db, s);
  assert.deepEqual(
    db.calls.map((c) => [c.id, c.ok, c.final ?? false]),
    [
      [10, false, true],
      [4, true, false],
    ],
  );
  assert.equal(s.files.has('profile-audio:final/u/a.m4a'), false, 'original apagado mesmo com a cópia falha');
});

test('exclusão do original com cópia pendente que dá certo: copia antes de apagar', async () => {
  const s = new FakeStorage(['profile-audio:final/u/a.m4a']);
  const pending = copyJob(11);
  const db = new FakeDb([deleteJob(5, 'profile-audio', 'final/u/a.m4a', [pending])]);
  await runJanitor(db, s);
  assert.ok(s.files.has('report-evidence:audio/r11/c.m4a'));
  assert.equal(s.files.has('profile-audio:final/u/a.m4a'), false);
  assert.deepEqual(
    db.calls.map((c) => [c.id, c.ok]),
    [
      [11, true],
      [5, true],
    ],
  );
});

test('cópia já tentada no mesmo ciclo não é repetida pela exclusão', async () => {
  const s = new FakeStorage(['profile-audio:final/u/a.m4a']);
  s.failCopy = true;
  const c = copyJob(12);
  const db = new FakeDb([c, deleteJob(6, 'profile-audio', 'final/u/a.m4a', [c])]);
  await runJanitor(db, s);
  assert.deepEqual(
    db.calls.map((x) => x.id),
    [12, 6],
  );
});

test('safeEqual compara o segredo sem atalho', () => {
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('abc', 'abcd'), false);
});

test('adaptador: 404 do download vira "não existe"; outros erros propagam', async () => {
  const client = (err: unknown): StorageClient => ({
    storage: {
      from: () => ({
        copy: async () => ({ error: null }),
        download: async () => ({ data: null, error: err as never }),
        list: async () => ({ data: [{ name: 'outro.m4a' }], error: null }),
        remove: async () => ({ error: { message: 'Object not found', statusCode: '404' } }),
      }),
    },
  });
  assert.equal(await storageAdapter(client({ message: 'Object not found', statusCode: '404' })).exists('b', 'p/a.m4a'), false);
  assert.equal(await storageAdapter(client(null)).exists('b', 'p/a.m4a'), true);
  await assert.rejects(storageAdapter(client({ message: 'boom', status: 500 })).exists('b', 'p/a.m4a'));
  assert.equal(await storageAdapter(client(null)).listed('b', 'p/a.m4a'), false);
  await storageAdapter(client(null)).remove('b', 'p/a.m4a');
  assert.equal(isNotFound({ status: 404 }), true);
  assert.equal(isNotFound(null), false);
});
