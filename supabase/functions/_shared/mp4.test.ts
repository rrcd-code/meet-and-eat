// Testes do validador de áudio (D-21 US-53 e notas do QA §10). Arquivos MP4 sintéticos montados aqui (sem áudio
// real nem dados pessoais). Rodam no Node 22+:
//   node --experimental-strip-types --test supabase/functions/_shared/mp4.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateM4a } from './mp4.ts';

type Opts = {
  frames?: number;
  frameSize?: number;
  sampleRate?: number;
  channels?: number;
  brand?: string;
  codec?: string;
  oti?: number;
  aot?: number;
  handler?: string;
  mvhdSeconds?: number; // adultera o mvhd
  mdhdSeconds?: number;
  sttsFrames?: number; // adultera o nº de quadros no stts
  stszCount?: number; // adultera o nº de amostras no stsz
  offsetDelta?: number; // desloca o offset do bloco
  chunks?: number; // nº de blocos (amostras divididas igualmente)
  co64?: boolean;
  twoTracks?: boolean;
  v1?: boolean;
};

const u8 = (n: number) => [n & 0xff];
const u16 = (n: number) => [(n >>> 8) & 0xff, n & 0xff];
const u32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
const u64 = (n: number) => [...u32(Math.floor(n / 2 ** 32)), ...u32(n >>> 0)];
const str = (s: string) => [...s].map((c) => c.charCodeAt(0));
const box = (type: string, ...parts: number[][]) => {
  const body = parts.flat();
  return [...u32(8 + body.length), ...str(type), ...body];
};
const full = (type: string, version: number, ...parts: number[][]) => box(type, [version, 0, 0, 0], ...parts);
const desc = (tag: number, body: number[]) => [tag, body.length, ...body];

function buildM4a(o: Opts = {}): Uint8Array {
  const sr = o.sampleRate ?? 44100;
  const frames = o.frames ?? Math.round((10 * sr) / 1024); // ~10 s
  const frameSize = o.frameSize ?? 186; // ~64 kbps
  const seconds = (frames * 1024) / sr;
  const ts = sr;
  const mvhdDur = Math.round((o.mvhdSeconds ?? seconds) * 1000);
  const mdhdDur = Math.round((o.mdhdSeconds ?? seconds) * ts);
  const chunks = o.chunks ?? 1;
  const perChunk = Math.ceil(frames / chunks);
  const v1 = o.v1 ? 1 : 0;
  const hdr = (timescale: number, duration: number) =>
    v1 ? [...u64(0), ...u64(0), ...u32(timescale), ...u64(duration)] : [...u32(0), ...u32(0), ...u32(timescale), ...u32(duration)];

  const esds = full(
    'esds',
    0,
    desc(0x03, [
      ...u16(1),
      0,
      ...desc(0x04, [o.oti ?? 0x40, 0x15, 0, 0, 0, ...u32(64000), ...u32(64000), ...desc(0x05, [((o.aot ?? 2) << 3) | 0x2, 0x08])]),
    ]),
  );
  const mp4a = box(
    o.codec ?? 'mp4a',
    [0, 0, 0, 0, 0, 0, ...u16(1)],
    [...u32(0), ...u32(0)],
    u16(o.channels ?? 1),
    u16(16),
    u16(0),
    u16(0),
    u32(sr * 65536),
    esds,
  );
  const stsd = full('stsd', 0, u32(1), mp4a);
  const stts = full('stts', 0, u32(1), u32(o.sttsFrames ?? frames), u32(1024));
  const stsc = full('stsc', 0, u32(1), u32(1), u32(perChunk), u32(1));
  const stsz = full('stsz', 0, u32(0), u32(o.stszCount ?? frames), ...Array.from({ length: frames }, () => u32(frameSize)));

  const build = (mdatStart: number) => {
    const offsets = Array.from({ length: chunks }, (_, c) => mdatStart + c * perChunk * frameSize + (o.offsetDelta ?? 0));
    const stco = o.co64
      ? full('co64', 0, u32(chunks), ...offsets.map(u64))
      : full('stco', 0, u32(chunks), ...offsets.map(u32));
    const stbl = box('stbl', stsd, stts, stsc, stsz, stco);
    const minf = box('minf', stbl);
    const mdia = box('mdia', full('mdhd', v1, hdr(ts, mdhdDur), u32(0)), full('hdlr', 0, u32(0), str(o.handler ?? 'soun'), u32(0), u32(0), u32(0), [0]), minf);
    const trak = box('trak', mdia);
    const moov = box('moov', full('mvhd', v1, hdr(1000, mvhdDur), new Array(80).fill(0)), trak, ...(o.twoTracks ? [trak] : []));
    return moov;
  };
  const ftyp = box('ftyp', str(o.brand ?? 'M4A '), u32(0), str(o.brand ?? 'isom'));
  const probe = build(0);
  const mdatStart = ftyp.length + probe.length + 8;
  const moov = build(mdatStart);
  const mdat = box('mdat', new Array(frames * frameSize).fill(0x11));
  return new Uint8Array([...ftyp, ...moov, ...mdat]);
}

const code = (o: Opts) => {
  const r = validateM4a(buildM4a(o));
  return r.ok ? 'ok' : r.code;
};
const detail = (o: Opts) => {
  const r = validateM4a(buildM4a(o));
  return r.ok ? 'ok' : r.detail;
};

test('M4A AAC-LC mono de 10 s a ~64 kbps é aceito com a duração real', () => {
  const r = validateM4a(buildM4a());
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.durationMs, Math.round((431 * 1024 * 1000) / 44100));
    assert.ok(r.kbps > 60 && r.kbps < 70);
  }
});

test('48 kHz, mvhd/mdhd versão 1 e co64 também valem', () => {
  assert.equal(code({ sampleRate: 48000, frameSize: 170 }), 'ok');
  assert.equal(code({ v1: true }), 'ok');
  assert.equal(code({ co64: true }), 'ok');
  assert.equal(code({ chunks: 4, frames: 432 }), 'ok');
});

test('limites de duração: 2 s e 30 s aceitos; < 2 s e 31 s recusados', () => {
  assert.equal(code({ frames: Math.ceil((2 * 44100) / 1024) }), 'ok');
  assert.equal(code({ frames: Math.round((30 * 44100) / 1024) }), 'ok');
  assert.equal(code({ frames: Math.round((1.5 * 44100) / 1024) }), 'audio_too_short');
  assert.equal(code({ frames: Math.round((31 * 44100) / 1024), frameSize: 150 }), 'audio_too_long');
});

test('31 s com mvhd e mdhd adulterados para 20 s continua audio_too_long (duração real pela tabela)', () => {
  assert.equal(code({ frames: Math.round((31 * 44100) / 1024), frameSize: 150, mvhdSeconds: 20, mdhdSeconds: 20 }), 'audio_too_long');
});

test('3 min pela API: audio_too_long mesmo acima de 600 KB', () => {
  assert.equal(code({ frames: Math.round((180 * 44100) / 1024), frameSize: 100 }), 'audio_too_long');
});

test('mvhd adulterado dentro do limite → durações divergentes = audio_invalid', () => {
  assert.equal(code({ mvhdSeconds: 20 }), 'audio_invalid');
  assert.equal(detail({ mvhdSeconds: 20 }), 'duration_mismatch:mvhd');
  assert.equal(detail({ mdhdSeconds: 5 }), 'duration_mismatch:mdhd');
});

test('arquivo acima de 600 KB dentro de 30 s: audio_too_large', () => {
  assert.equal(code({ frames: Math.round((30 * 44100) / 1024), frameSize: 480 }), 'audio_too_large');
});

test('taxa de bits fora de 32–160 kbps: audio_invalid', () => {
  assert.equal(detail({ frameSize: 60 }).startsWith('bitrate:'), true);
  assert.equal(code({ frameSize: 60 }), 'audio_invalid');
  assert.equal(code({ frameSize: 470, frames: Math.round((5 * 44100) / 1024) }), 'audio_invalid');
});

test('stsz com nº de amostras diferente do stts: audio_invalid', () => {
  assert.equal(detail({ stszCount: 400 }), 'stsz_stts_mismatch');
  assert.equal(detail({ sttsFrames: 430 }), 'stsz_stts_mismatch');
});

test('offsets de stco/co64 + tamanhos do stsz fora do mdat: audio_invalid', () => {
  assert.equal(detail({ offsetDelta: 10 }), 'chunk_outside_mdat');
  assert.equal(detail({ offsetDelta: -40 }), 'chunk_outside_mdat');
  assert.equal(detail({ co64: true, offsetDelta: 1 }), 'chunk_outside_mdat');
  assert.equal(detail({ chunks: 3, frames: 432, offsetDelta: 5 }), 'chunk_outside_mdat');
});

test('contêiner, codec, canais, taxa de amostragem e faixas fora do padrão: audio_invalid', () => {
  assert.equal(detail({ brand: 'qt  ' }), 'brand');
  assert.equal(detail({ codec: 'Opus' }), 'codec_not_mp4a');
  assert.equal(detail({ oti: 0x6b }), 'codec_not_aac');
  assert.equal(detail({ aot: 5 }), 'codec_not_aac_lc');
  assert.equal(detail({ channels: 2 }), 'channels');
  assert.equal(detail({ sampleRate: 22050, frameSize: 370 }), 'sample_rate');
  assert.equal(detail({ handler: 'vide' }), 'not_audio');
  assert.equal(detail({ twoTracks: true }), 'box_count:trak:2');
});

test('tipo falso e arquivo truncado: audio_invalid; lixo grande: audio_too_large', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  assert.equal((validateM4a(png) as { code: string }).code, 'audio_invalid');
  const good = buildM4a();
  assert.equal((validateM4a(good.slice(0, good.length - 500)) as { code: string }).code, 'audio_invalid');
  assert.equal((validateM4a(new Uint8Array(700 * 1024)) as { code: string }).code, 'audio_too_large');
  assert.equal((validateM4a(new Uint8Array(0)) as { code: string }).code, 'audio_invalid');
});
