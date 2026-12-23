// Testes do validador de áudio (D-21 US-53 e notas do QA §10). Arquivos MP4 sintéticos montados aqui (sem áudio
// real nem dados pessoais). Rodam no Node 22+:
//   node --experimental-strip-types --test supabase/functions/_shared/mp4.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { rebuildCanonicalM4a, validateM4a } from './mp4.ts';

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
  ascRate?: number; // taxa no AudioSpecificConfig (o que o decodificador usa)
  ascChannels?: number;
  ascExplicit?: number; // frequência explícita (índice 0xF)
  sttsDelta?: number;
  extraMdats?: number;
  padBytes?: number; // caixa 'free' depois do mdat
  sttsLast?: number; // delta do último quadro (fim real do áudio)
  sttsOdd?: number; // nº de quadros com delta 512
  mdatExtra?: number; // bytes no mdat fora dos blocos do stsz
  trailing?: number; // bytes soltos depois do mdat
  elst?: { entries?: number; mediaTime?: number; seconds?: number };
  mvex?: boolean;
  moof?: boolean;
  frame960?: boolean;
  sbrSync?: 0 | 1; // extensão de sincronismo 0x2b7 com sbrPresentFlag
};

const ASC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
function asc(aot: number, rate: number, channels: number, explicit?: number, frame960 = false, sbrSync?: 0 | 1): number[] {
  let bits = aot.toString(2).padStart(5, '0');
  if (explicit !== undefined) bits += '1111' + explicit.toString(2).padStart(24, '0');
  else bits += ASC_RATES.indexOf(rate).toString(2).padStart(4, '0');
  bits += channels.toString(2).padStart(4, '0');
  bits += (frame960 ? '1' : '0') + '00';
  bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, '0');
  if (sbrSync !== undefined) bits += ('01010110111' + '00101' + String(sbrSync)).padEnd(24, '0');
  return Array.from({ length: bits.length / 8 }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8), 2));
}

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
      ...desc(0x04, [o.oti ?? 0x40, 0x15, 0, 0, 0, ...u32(64000), ...u32(64000), ...desc(0x05, asc(o.aot ?? 2, o.ascRate ?? sr, o.ascChannels ?? 1, o.ascExplicit, o.frame960, o.sbrSync))]),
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
  const sttsFrames = o.sttsFrames ?? frames;
  const odd = o.sttsOdd ?? 0;
  const runs: [number, number][] = [[sttsFrames - odd - (o.sttsLast ? 1 : 0), o.sttsDelta ?? 1024]];
  if (odd) runs.push([odd, 512]);
  if (o.sttsLast) runs.push([1, o.sttsLast]);
  const stts = full('stts', 0, u32(runs.length), ...runs.flatMap(([c, d]) => [u32(c), u32(d)]));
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
    const edts = o.elst
      ? [
          box(
            'edts',
            full(
              'elst',
              0,
              u32(o.elst.entries ?? 1),
              ...Array.from({ length: o.elst.entries ?? 1 }, () => [
                ...u32(Math.round((o.elst!.seconds ?? seconds) * 1000)),
                ...u32(o.elst!.mediaTime ?? 1024),
                ...u32(0x00010000),
              ]),
            ),
          ),
        ]
      : [];
    const trak = box('trak', ...edts, mdia);
    const mvex = o.mvex ? [box('mvex', full('trex', 0, u32(1), u32(1), u32(1024), u32(0), u32(0)))] : [];
    const moov = box(
      'moov',
      full('mvhd', v1, hdr(1000, mvhdDur), new Array(80).fill(0)),
      trak,
      ...(o.twoTracks ? [trak] : []),
      ...mvex,
    );
    return moov;
  };
  const ftyp = box('ftyp', str(o.brand ?? 'M4A '), u32(0), str(o.brand ?? 'isom'));
  const probe = build(0);
  const mdatStart = ftyp.length + probe.length + 8;
  const moov = build(mdatStart);
  const mdat = box('mdat', new Array(frames * frameSize + (o.mdatExtra ?? 0)).fill(0x11));
  const extra = Array.from({ length: o.extraMdats ?? 0 }, () => box('mdat')).flat();
  const pad = o.padBytes ? box('free', new Array(o.padBytes).fill(0)) : [];
  const moof = o.moof ? [...box('moof', full('mfhd', 0, u32(1))), ...box('mdat', new Array(4000).fill(0x22))] : [];
  const trailing = new Array(o.trailing ?? 0).fill(0x33);
  return new Uint8Array([...ftyp, ...moov, ...mdat, ...extra, ...pad, ...moof, ...trailing]);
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

test('QA #41 P1: AAC de 8 kHz rotulado como 48 kHz (mp4a + mdhd + mvhd adulterados) é recusado', () => {
  // 180 s reais a 8 kHz = 1406 quadros; o rótulo de 48 kHz faria parecer 30 s
  const frames = Math.round((180 * 8000) / 1024);
  const o = { sampleRate: 48000, ascRate: 8000, frames, frameSize: 64, mvhdSeconds: (frames * 1024) / 48000 };
  assert.equal(code(o), 'audio_invalid');
  assert.equal(detail(o), 'sample_rate_mismatch');
});

test('ASC: só AAC-LC mono nas taxas permitidas; frequência explícita conferida', () => {
  assert.equal(detail({ ascRate: 48000 }), 'sample_rate_mismatch'); // mp4a/mdhd 44,1 kHz × ASC 48 kHz
  assert.equal(detail({ ascChannels: 2 }), 'asc_channels');
  assert.equal(code({ ascExplicit: 44100 }), 'ok');
  assert.equal(detail({ ascExplicit: 8000 }), 'sample_rate_mismatch');
  assert.equal(detail({ aot: 31 }), 'codec_not_aac_lc');
  assert.equal(detail({ aot: 29 }), 'codec_not_aac_lc'); // HE-AAC v2 (PS)
});

test('stts com quadro maior que 1024 ou todos diferentes de 1024: audio_invalid', () => {
  assert.equal(detail({ sttsDelta: 2048 }), 'stts_delta');
  assert.equal(detail({ sttsDelta: 960 }), 'stts_delta');
});

test('modelo estrito: um único mdat, sem fragmentos, sem caixa desconhecida, sem bytes escondidos', () => {
  assert.equal(detail({ extraMdats: 1 }), 'box_count:mdat:2');
  assert.equal(detail({ mvex: true }), 'box_not_allowed:moov/mvex');
  assert.equal(detail({ moof: true }), 'box_not_allowed:top/moof');
  assert.equal(detail({ mdatExtra: 50_000 }), 'mdat_not_covered');
  assert.equal(detail({ mdatExtra: 1 }), 'mdat_not_covered');
  assert.equal(code({ trailing: 3000 }), 'audio_invalid');
  assert.equal(code({ padBytes: 100 }), 'ok'); // free/skip permitidos
});

test('QA #41: 150 s escondidos num fragmento depois do mdat principal (mvex + moof) são recusados', () => {
  // moov "normal" de 25 s + mvex + moof/mdat extra: o validador não pode ignorar o resto do arquivo
  assert.equal(code({ frames: Math.round((25 * 44100) / 1024), mvex: true, moof: true }), 'audio_invalid');
  assert.equal(code({ frames: Math.round((25 * 44100) / 1024), moof: true }), 'audio_invalid');
});

test('edição: só uma entrada de priming (como o ffmpeg grava)', () => {
  assert.equal(code({ elst: {} }), 'ok');
  assert.equal(detail({ elst: { entries: 2 } }), 'elst_entries');
  assert.equal(detail({ elst: { mediaTime: 100_000 } }), 'elst_not_priming');
  assert.equal(detail({ elst: { seconds: 25 } }), 'duration_mismatch:elst');
});

test('variação do codificador: último quadro mais curto e priming aceitos; mais que 2 quadros fora de 1024, não', () => {
  assert.equal(code({ sttsLast: 680 }), 'ok');
  assert.equal(code({ sttsOdd: 1, sttsLast: 340 }), 'ok');
  assert.equal(detail({ sttsOdd: 3 }), 'stts_delta');
});

test('HE-AAC / SBR e quadro de 960 são recusados', () => {
  assert.equal(detail({ aot: 5 }), 'codec_not_aac_lc');
  assert.equal(detail({ sbrSync: 1 }), 'asc_sbr_or_extension');
  assert.equal(code({ sbrSync: 0 }), 'ok'); // ffmpeg declara "SBR ausente" assim
  assert.equal(detail({ frame960: true }), 'asc_frame_length');
});

const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

test('arquivos reais do ffmpeg (AAC-LC mono 44,1/48 kHz, com faststart) passam', () => {
  for (const f of ['ffmpeg-aaclc-44k-mono.m4a', 'ffmpeg-aaclc-48k-mono-faststart.m4a']) {
    const r = validateM4a(fixture(f));
    assert.equal(r.ok, true, `${f}: ${JSON.stringify(r)}`);
    if (r.ok) assert.ok(r.durationMs > 2900 && r.durationMs < 3200);
  }
});

test('arquivos reais fora do perfil são recusados', () => {
  const d = (f: string) => {
    const r = validateM4a(fixture(f));
    return r.ok ? 'ok' : r.detail;
  };
  assert.match(d('ffmpeg-fragmented.m4a'), /box_not_allowed/);
  assert.equal(d('ffmpeg-two-tracks.m4a'), 'box_count:trak:2');
  assert.equal(d('ffmpeg-stereo.m4a'), 'channels');
  assert.equal(d('ffmpeg-22k.m4a'), 'sample_rate');
  // dado escondido no fim de um arquivo bom
  const good = fixture('ffmpeg-aaclc-44k-mono.m4a');
  const hidden = new Uint8Array([...good, ...new Array(2048).fill(7)]);
  assert.equal(validateM4a(hidden).ok, false);
});

test('taxa das amostras de áudio (stsz) fora da faixa mesmo com o arquivo "inflado": audio_invalid', () => {
  // 10 s com quadros de 20 bytes (~3,5 kbps) + 60 KB de enchimento: o arquivo parece ~52 kbps
  assert.equal(detail({ frameSize: 20, padBytes: 60_000 }).startsWith('audio_bitrate:'), true);
});

// caixas filhas (tipo, início do payload, fim) para conferir a reconstrução
function boxes(b: Uint8Array, from = 0, to = b.length): { type: string; payload: number; end: number }[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out: { type: string; payload: number; end: number }[] = [];
  for (let at = from; at < to; ) {
    const size = v.getUint32(at);
    out.push({ type: String.fromCharCode(...b.subarray(at + 4, at + 8)), payload: at + 8, end: at + size });
    at += size;
  }
  return out;
}
const kid = (b: Uint8Array, parent: { payload: number; end: number }, type: string, skip = 0) =>
  boxes(b, parent.payload + skip, parent.end).find((x) => x.type === type)!;

test('M9A2-03: reconstrução canônica de arquivos reais do ffmpeg — só caixas mínimas e amostras idênticas', () => {
  for (const f of ['ffmpeg-aaclc-44k-mono.m4a', 'ffmpeg-aaclc-48k-mono-faststart.m4a']) {
    const original = fixture(f);
    const r = rebuildCanonicalM4a(original);
    assert.equal(r.ok, true, f);
    if (!r.ok) continue;
    const out = r.bytes;
    const top = boxes(out);
    assert.deepEqual(top.map((x) => x.type), ['ftyp', 'moov', 'mdat'], 'topo só ftyp/moov/mdat');
    const moov = top[1];
    assert.deepEqual(boxes(out, moov.payload, moov.end).map((x) => x.type), ['mvhd', 'trak'], 'sem udta/metadados');
    const trak = kid(out, moov, 'trak');
    assert.deepEqual(boxes(out, trak.payload, trak.end).map((x) => x.type), ['tkhd', 'mdia'], 'sem edts');
    const stbl = kid(out, kid(out, kid(out, trak, 'mdia'), 'minf'), 'stbl');
    assert.deepEqual(boxes(out, stbl.payload, stbl.end).map((x) => x.type), ['stsd', 'stts', 'stsc', 'stsz', 'stco']);
    // amostras byte a byte iguais ao mdat original
    const om = boxes(original).find((x) => x.type === 'mdat')!;
    assert.deepEqual(Buffer.from(out.subarray(top[2].payload, top[2].end)), Buffer.from(original.subarray(om.payload, om.end)));
    // o arquivo novo passa no validador, com a mesma duração (±50 ms) e nunca maior que o enviado
    const again = validateM4a(out);
    assert.equal(again.ok, true);
    const before = validateM4a(original);
    if (again.ok && before.ok) assert.ok(Math.abs(again.durationMs - before.durationMs) <= 50);
    assert.ok(out.length <= original.length);
  }
});

test('M9A2-03: enchimento, metadados e edições somem na reconstrução', () => {
  const crafted = buildM4a({ padBytes: 20_000, elst: {} });
  assert.equal(validateM4a(crafted).ok, true);
  const r = rebuildCanonicalM4a(crafted);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200));
  if (r.ok) {
    assert.deepEqual(boxes(r.bytes).map((x) => x.type), ['ftyp', 'moov', 'mdat']);
    assert.ok(r.bytes.length < crafted.length - 19_000, "enchimento removido");
  }
});

test('M9A2-03: tamanho por amostra limitado ao quadro AAC-LC mono (4–768 bytes)', () => {
  assert.equal(detail({ frameSize: 769, frames: Math.round((3 * 44100) / 1024) }), 'sample_size');
  assert.equal(detail({ frameSize: 3 }), 'sample_size');
  assert.equal(code({ frameSize: 768, frames: Math.round((3 * 44100) / 1024) }), 'audio_invalid'); // 768 cabe, mas taxa > 160 kbps
});

test('M9A2-03: arquivos montados que o validador recusa também não são reconstruídos', () => {
  for (const o of [{ mvex: true, moof: true }, { mdatExtra: 100 }, { sbrSync: 1 as const }, { twoTracks: true }, { ascRate: 8000, sampleRate: 48000 }]) {
    assert.equal(rebuildCanonicalM4a(buildM4a(o)).ok, false, JSON.stringify(o));
  }
});
