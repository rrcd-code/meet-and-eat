// Validação do áudio do perfil sem transcodificar (D-21 US-53, D21-05). MODELO ESTRITO (QA #41): só o formato
// que o app grava é aceito — lista fechada de caixas em cada nível (sem fragmentos, sem 2ª faixa, 1 único mdat,
// edição só de priming), o mdat é inteiramente coberto pelos blocos do stsz/stco (nenhum byte escondido) e a
// duração vem do nº de quadros × 1024 ÷ taxa do AudioSpecificConfig. Detalhes:
// ftyp (M4A/isom/mp42), uma única faixa `soun` com entrada `mp4a` (AAC-LC, esds OTI 0x40), 1 canal,
// 44,1 ou 48 kHz; durações de mvhd, mdhd e da tabela de amostras (stts) e duração real (nº de quadros × 1024 ÷ taxa);
// stsz com o mesmo nº de amostras do stts; blocos (stco/co64 + stsc + stsz) dentro do mdat.
// Sem dependências: roda no Deno (Edge Function) e no Node (testes).

export type AudioErrorCode = 'audio_invalid' | 'audio_too_long' | 'audio_too_short' | 'audio_too_large';

export type AudioCheck =
  | { ok: true; durationMs: number; sampleRate: number; kbps: number }
  | { ok: false; code: AudioErrorCode; detail: string };

export const AUDIO_LIMITS = {
  maxBytes: 600 * 1024,
  minSec: 2,
  maxSec: 30.5,
  toleranceSec: 0.5,
  minKbps: 32,
  maxKbps: 160,
  sampleRates: [44100, 48000],
  maxEntries: 1_000_000,
  maxPrimingSamples: 4096,
  // quadro AAC-LC mono: no máx. 6144 bits (768 bytes, ISO 14496-3); abaixo de 4 bytes não é quadro plausível
  maxSampleBytes: 768,
  minSampleBytes: 4,
} as const;

// Caixas permitidas em cada nível (o resto é recusado: moof, mfra, mvex, sidx, uuid, stss…)
const ALLOWED: Record<string, ReadonlySet<string>> = {
  top: new Set(['ftyp', 'moov', 'mdat', 'free', 'skip']),
  moov: new Set(['mvhd', 'trak', 'udta', 'free', 'skip']),
  trak: new Set(['tkhd', 'edts', 'mdia', 'udta']),
  edts: new Set(['elst']),
  mdia: new Set(['mdhd', 'hdlr', 'minf']),
  minf: new Set(['smhd', 'dinf', 'stbl']),
  stbl: new Set(['stsd', 'stts', 'stsc', 'stsz', 'stco', 'co64', 'sgpd', 'sbgp']),
};

function allowOnly(boxes: Box[], level: string): void {
  for (const b of boxes) if (!ALLOWED[level].has(b.type)) throw new Invalid(`box_not_allowed:${level}/${b.type}`);
}

// Índices de frequência do AudioSpecificConfig (ISO 14496-3)
const ASC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

const BRANDS = ['M4A ', 'isom', 'mp42'];

class Invalid extends Error {}

type Box = { type: string; start: number; payload: number; end: number };

const fourcc = (b: Uint8Array, at: number): string => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);

class Reader {
  readonly b: Uint8Array;
  private readonly view: DataView;
  constructor(b: Uint8Array) {
    this.b = b;
    this.view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }
  need(at: number, n: number): void {
    if (at < 0 || n < 0 || at + n > this.b.length) throw new Invalid('truncated');
  }
  u8(at: number): number {
    this.need(at, 1);
    return this.b[at];
  }
  u16(at: number): number {
    this.need(at, 2);
    return this.view.getUint16(at);
  }
  u32(at: number): number {
    this.need(at, 4);
    return this.view.getUint32(at);
  }
  u64(at: number): number {
    this.need(at, 8);
    const v = this.view.getBigUint64(at);
    if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new Invalid('u64_overflow');
    return Number(v);
  }
}

function children(r: Reader, from: number, to: number): Box[] {
  const out: Box[] = [];
  let at = from;
  while (at < to) {
    if (to - at < 8) throw new Invalid('box_header');
    let size = r.u32(at);
    const type = fourcc(r.b, at + 4);
    let payload = at + 8;
    if (size === 1) {
      size = r.u64(at + 8);
      payload = at + 16;
    } else if (size === 0) {
      size = to - at;
    }
    const end = at + size;
    if (size < payload - at || end > to) throw new Invalid(`box_size:${type}`);
    out.push({ type, start: at, payload, end });
    at = end;
  }
  return out;
}

const only = (boxes: Box[], type: string): Box => {
  const found = boxes.filter((x) => x.type === type);
  if (found.length !== 1) throw new Invalid(`box_count:${type}:${found.length}`);
  return found[0];
};

function headerDuration(r: Reader, box: Box): { timescale: number; duration: number } {
  const version = r.u8(box.payload);
  const p = box.payload + 4;
  const timescale = version === 1 ? r.u32(p + 16) : r.u32(p + 8);
  const duration = version === 1 ? r.u64(p + 20) : r.u32(p + 12);
  if (timescale === 0) throw new Invalid(`timescale:${box.type}`);
  return { timescale, duration };
}

// Descritores do esds (ISO 14496-1): tag + tamanho variável (até 4 bytes)
function descriptor(r: Reader, at: number, end: number): { tag: number; body: number; next: number } {
  const tag = r.u8(at);
  let len = 0;
  let p = at + 1;
  for (let i = 0; i < 4; i++) {
    const c = r.u8(p++);
    len = (len << 7) | (c & 0x7f);
    if (!(c & 0x80)) break;
  }
  if (p + len > end) throw new Invalid('esds_len');
  return { tag, body: p, next: p + len };
}

// Lê o AudioSpecificConfig: só AAC-LC (objeto 2, sem escape), mono (canal 1), e devolve a taxa que o decodificador
// usa de verdade (QA #41 P1: rótulo do mp4a/mdhd pode mentir; o decodificador segue o ASC).
function checkEsds(r: Reader, esds: Box): number {
  const end = esds.end;
  const es = descriptor(r, esds.payload + 4, end);
  if (es.tag !== 0x03) throw new Invalid('esds_es');
  const flags = r.u8(es.body + 2);
  let p = es.body + 3;
  if (flags & 0x80) p += 2;
  if (flags & 0x40) p += 1 + r.u8(p);
  if (flags & 0x20) p += 2;
  const dc = descriptor(r, p, es.next);
  if (dc.tag !== 0x04) throw new Invalid('esds_dc');
  if (r.u8(dc.body) !== 0x40) throw new Invalid('codec_not_aac');
  const dsi = descriptor(r, dc.body + 13, dc.next);
  if (dsi.tag !== 0x05) throw new Invalid('esds_dsi');
  const len = dsi.next - dsi.body;
  if (len < 2) throw new Invalid('esds_asc');
  const byte = (i: number) => (i < len ? r.u8(dsi.body + i) : 0);
  const bits = ((byte(0) << 24) | (byte(1) << 16) | (byte(2) << 8) | byte(3)) >>> 0;
  const aot = (bits >>> 27) & 0x1f;
  if (aot !== 2) throw new Invalid('codec_not_aac_lc');
  const index = (bits >>> 23) & 0x0f;
  let rate: number;
  let channel: number;
  // bit a bit depois de objeto (5) e índice (4)
  let pos = 9;
  const take = (n: number): number => {
    let v = 0;
    for (let k = 0; k < n; k++, pos++) v = (v << 1) | ((byte(pos >> 3) >> (7 - (pos & 7))) & 1);
    return v;
  };
  if (index === 0x0f) {
    rate = take(24); // frequência explícita — só vale se for uma das taxas permitidas
  } else {
    rate = ASC_RATES[index] ?? 0;
  }
  channel = take(4);
  if (channel !== 1) throw new Invalid('asc_channels');
  // GASpecificConfig: quadro de 1024 (sem 960), sem core coder, sem extensão
  if (take(1) !== 0) throw new Invalid('asc_frame_length');
  if (take(1) !== 0 || take(1) !== 0) throw new Invalid('asc_extension');
  // o resto só pode ser a extensão de sincronismo que declara SBR AUSENTE (0x2b7, objeto 5, flag 0 — ffmpeg)
  const usedBytes = Math.ceil(pos / 8);
  if (len > usedBytes) {
    const rest = len - usedBytes;
    pos = usedBytes * 8;
    if (rest !== 3 || take(11) !== 0x2b7 || take(5) !== 5 || take(1) !== 0) throw new Invalid('asc_sbr_or_extension');
  }
  return rate;
}

export function validateM4a(bytes: Uint8Array, limits = AUDIO_LIMITS): AudioCheck {
  let parsed: ReturnType<typeof parse>;
  try {
    parsed = parse(bytes, limits);
  } catch (e) {
    const detail = e instanceof Invalid ? e.message : 'parse_error';
    if (bytes.length > limits.maxBytes) return { ok: false, code: 'audio_too_large', detail };
    return { ok: false, code: 'audio_invalid', detail };
  }
  const { realSec, sttsSec, mdhdSec, mvhdSec, sampleRate, audioKbps, editSec } = parsed;
  // a duração real vem da tabela de amostras: mvhd adulterado não esconde um arquivo longo
  if (realSec > limits.maxSec || sttsSec > limits.maxSec) return { ok: false, code: 'audio_too_long', detail: `${realSec}s` };
  if (realSec < limits.minSec) return { ok: false, code: 'audio_too_short', detail: `${realSec}s` };
  if (bytes.length > limits.maxBytes) return { ok: false, code: 'audio_too_large', detail: `${bytes.length}B` };
  for (const [name, d] of [
    ['mvhd', mvhdSec],
    ['mdhd', mdhdSec],
    ['stts', sttsSec],
    ['elst', editSec ?? realSec],
  ] as const) {
    if (Math.abs(d - realSec) > limits.toleranceSec) return { ok: false, code: 'audio_invalid', detail: `duration_mismatch:${name}` };
  }
  // taxa média do arquivo e das amostras de áudio (stsz) dentro de 32–160 kbps
  const kbps = (bytes.length * 8) / realSec / 1000;
  if (kbps < limits.minKbps || kbps > limits.maxKbps) return { ok: false, code: 'audio_invalid', detail: `bitrate:${kbps.toFixed(1)}` };
  if (audioKbps < limits.minKbps || audioKbps > limits.maxKbps)
    return { ok: false, code: 'audio_invalid', detail: `audio_bitrate:${audioKbps.toFixed(1)}` };
  return { ok: true, durationMs: Math.round(realSec * 1000), sampleRate, kbps };
}

function parse(bytes: Uint8Array, limits: typeof AUDIO_LIMITS) {
  const r = new Reader(bytes);
  const top = children(r, 0, bytes.length);
  if (top.length === 0 || top[0].type !== 'ftyp') throw new Invalid('ftyp_first');
  allowOnly(top, 'top');
  if (top.filter((x) => x.type === 'ftyp').length !== 1) throw new Invalid('box_count:ftyp');
  const ftyp = top[0];
  const brands = [fourcc(bytes, ftyp.payload)];
  for (let p = ftyp.payload + 8; p + 4 <= ftyp.end; p += 4) brands.push(fourcc(bytes, p));
  if (!brands.some((b) => BRANDS.includes(b))) throw new Invalid('brand');
  const moov = only(top, 'moov');
  const mdat = only(top, 'mdat'); // um único mdat

  const moovKids = children(r, moov.payload, moov.end);
  allowOnly(moovKids, 'moov');
  const mvhd = headerDuration(r, only(moovKids, 'mvhd'));
  const trak = only(moovKids, 'trak'); // uma única faixa
  const trakKids = children(r, trak.payload, trak.end);
  allowOnly(trakKids, 'trak');
  const mdia = only(trakKids, 'mdia');
  const mdiaKids = children(r, mdia.payload, mdia.end);
  allowOnly(mdiaKids, 'mdia');
  const mdhd = headerDuration(r, only(mdiaKids, 'mdhd'));
  const hdlr = only(mdiaKids, 'hdlr');
  if (fourcc(bytes, hdlr.payload + 8) !== 'soun') throw new Invalid('not_audio');
  const minf = only(mdiaKids, 'minf');
  const minfKids = children(r, minf.payload, minf.end);
  allowOnly(minfKids, 'minf');
  const stbl = only(minfKids, 'stbl');
  const st = children(r, stbl.payload, stbl.end);
  allowOnly(st, 'stbl');

  // edição: no máximo 1 entrada, taxa 1, só pulando o priming do codificador (ffmpeg grava assim)
  const edts = trakKids.filter((x) => x.type === 'edts');
  if (edts.length > 1) throw new Invalid('box_count:edts');
  let editSec: number | null = null;
  if (edts.length === 1) {
    const ek = children(r, edts[0].payload, edts[0].end);
    allowOnly(ek, 'edts');
    const elst = only(ek, 'elst');
    const v = r.u8(elst.payload);
    if (r.u32(elst.payload + 4) !== 1) throw new Invalid('elst_entries');
    const e = elst.payload + 8;
    const segment = v === 1 ? r.u64(e) : r.u32(e);
    const mediaTime = v === 1 ? r.u64(e + 8) : r.u32(e + 4);
    const rate = r.u32(e + (v === 1 ? 16 : 8));
    if (rate !== 0x00010000 || mediaTime > limits.maxPrimingSamples) throw new Invalid('elst_not_priming');
    editSec = segment / mvhd.timescale;
  }

  // stsd: 1 entrada mp4a, mono, 44,1/48 kHz, esds AAC-LC
  const stsd = only(st, 'stsd');
  if (r.u32(stsd.payload + 4) !== 1) throw new Invalid('stsd_entries');
  const [entry] = children(r, stsd.payload + 8, stsd.end);
  if (!entry || entry.type !== 'mp4a') throw new Invalid('codec_not_mp4a');
  const channels = r.u16(entry.payload + 16);
  const sampleRate = r.u32(entry.payload + 24) >>> 16;
  if (channels !== 1) throw new Invalid('channels');
  if (!(limits.sampleRates as readonly number[]).includes(sampleRate)) throw new Invalid('sample_rate');
  const ascRate = checkEsds(r, only(children(r, entry.payload + 28, entry.end), 'esds'));
  // as três fontes da taxa precisam coincidir: ASC (o que o decodificador usa), mp4a e timescale do mdhd
  if (ascRate !== sampleRate || mdhd.timescale !== sampleRate) throw new Invalid('sample_rate_mismatch');

  // stts: nº de quadros e soma dos deltas
  const stts = only(st, 'stts');
  const sttsN = r.u32(stts.payload + 4);
  if (sttsN > limits.maxEntries) throw new Invalid('stts_entries');
  let frames = 0;
  let deltas = 0;
  let odd = 0;
  for (let i = 0; i < sttsN; i++) {
    const count = r.u32(stts.payload + 8 + i * 8);
    frames += count;
    const delta = r.u32(stts.payload + 12 + i * 8);
    // AAC-LC: quadros de 1024 amostras; o codificador pode encurtar o 1º/último (priming/fim) — no máx. 2 quadros
    if (delta < 1 || delta > 1024) throw new Invalid('stts_delta');
    if (delta !== 1024) odd += count;
    deltas += count * delta;
  }
  if (odd > 2) throw new Invalid('stts_delta');
  if (frames === 0 || frames > limits.maxEntries) throw new Invalid('stts_frames');

  // stsz: mesmo nº de amostras
  const stsz = only(st, 'stsz');
  const fixed = r.u32(stsz.payload + 4);
  const count = r.u32(stsz.payload + 8);
  if (count !== frames) throw new Invalid('stsz_stts_mismatch');
  const sizeOf = (i: number): number => (fixed !== 0 ? fixed : r.u32(stsz.payload + 12 + i * 4));
  if (fixed === 0) r.need(stsz.payload + 12, count * 4);
  let audioBytes = 0;
  const sizes: number[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const sz = sizeOf(i);
    if (sz < limits.minSampleBytes || sz > limits.maxSampleBytes) throw new Invalid('sample_size');
    sizes[i] = sz;
    audioBytes += sz;
  }

  // stco/co64 + stsc: cada bloco precisa caber num mdat
  const stcoBoxes = st.filter((x) => x.type === 'stco' || x.type === 'co64');
  if (stcoBoxes.length !== 1) throw new Invalid('chunk_offsets');
  const stco = stcoBoxes[0];
  const wide = stco.type === 'co64';
  const chunks = r.u32(stco.payload + 4);
  if (chunks === 0 || chunks > limits.maxEntries) throw new Invalid('chunk_count');
  const offset = (c: number): number => (wide ? r.u64(stco.payload + 8 + c * 8) : r.u32(stco.payload + 8 + c * 4));
  const stsc = only(st, 'stsc');
  const runs = r.u32(stsc.payload + 4);
  if (runs === 0 || runs > limits.maxEntries) throw new Invalid('stsc_entries');
  const run = (i: number) => ({
    first: r.u32(stsc.payload + 8 + i * 12),
    perChunk: r.u32(stsc.payload + 12 + i * 12),
  });
  if (audioBytes !== mdat.end - mdat.payload) throw new Invalid('mdat_not_covered'); // nenhum byte escondido
  let expected = mdat.payload; // blocos em ordem, encostados, cobrindo o mdat inteiro
  let sample = 0;
  let runIdx = 0;
  if (run(0).first !== 1) throw new Invalid('stsc_first');
  for (let c = 1; c <= chunks; c++) {
    while (runIdx + 1 < runs && run(runIdx + 1).first <= c) runIdx++;
    const per = run(runIdx).perChunk;
    let size = 0;
    for (let k = 0; k < per; k++) {
      if (sample >= count) throw new Invalid('stsc_samples');
      size += sizeOf(sample++);
    }
    const start = offset(c - 1);
    if (start !== expected || start + size > mdat.end) throw new Invalid('chunk_outside_mdat');
    expected = start + size;
  }
  if (sample !== count) throw new Invalid('stsc_samples');

  return {
    sampleRate,
    realSec: (frames * 1024) / sampleRate,
    audioKbps: (audioBytes * 8) / ((frames * 1024) / sampleRate) / 1000,
    sttsSec: deltas / mdhd.timescale,
    mdhdSec: mdhd.duration / mdhd.timescale,
    mvhdSec: mvhd.duration / mvhd.timescale,
    editSec,
    frames,
    sizes,
    mdatStart: mdat.payload,
    mdatEnd: mdat.end,
  };
}

// ---------------------------------------------------------------------------
// Reconstrução canônica (QA #41 reteste 2, DECISION-LOG M9A2-03): o servidor nunca guarda os bytes enviados.
// Monta um MP4 novo só com as amostras AAC-LC validadas (cópia byte a byte) e caixas mínimas: ftyp, moov
// (mvhd, trak: tkhd, mdia: mdhd, hdlr, minf: smhd, dinf, stbl: stsd/mp4a/esds mínimo, stts 1024, stsc, stsz, stco)
// e mdat. Some com enchimento, capa, metadados, edições e qualquer dado fora das amostras.
// ---------------------------------------------------------------------------
export type Rebuilt = { ok: true; bytes: Uint8Array; durationMs: number; sampleRate: number } | Extract<AudioCheck, { ok: false }>;

const be32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
const be16 = (n: number) => [(n >>> 8) & 0xff, n & 0xff];
const ascii = (t: string) => [...t].map((c) => c.charCodeAt(0));
const mk = (type: string, ...parts: number[][]): number[] => {
  const body = parts.flat();
  return [...be32(8 + body.length), ...ascii(type), ...body];
};
const mkFull = (type: string, flags: number, ...parts: number[][]) => mk(type, [0, (flags >>> 16) & 0xff, (flags >>> 8) & 0xff, flags & 0xff], ...parts);
const len7 = (body: number[], tag: number) => [tag, 0x80, 0x80, 0x80, body.length, ...body];

export function rebuildCanonicalM4a(bytes: Uint8Array, limits = AUDIO_LIMITS): Rebuilt {
  const check = validateM4a(bytes, limits);
  if (!check.ok) return check;
  const p = parse(bytes, limits);
  const frames = p.frames;
  const rate = p.sampleRate;
  const mediaDur = frames * 1024;
  const ms = Math.round((mediaDur / rate) * 1000);
  const idx = ASC_RATES.indexOf(rate);
  // AudioSpecificConfig mínimo: AAC-LC (2), índice da taxa, mono (1), quadro de 1024, sem extensões
  const asc = [(2 << 3) | (idx >> 1), ((idx & 1) << 7) | (1 << 3)];
  const avgBitrate = Math.round((p.sizes.reduce((a, b) => a + b, 0) * 8) / (mediaDur / rate));
  const esds = mkFull(
    'esds',
    0,
    len7(
      [...be16(1), 0, ...len7([0x40, 0x15, 0, 0x03, 0x00, ...be32(avgBitrate), ...be32(avgBitrate), ...len7(asc, 0x05)], 0x04), ...len7([0x02], 0x06)],
      0x03,
    ),
  );
  const mp4a = mk('mp4a', [0, 0, 0, 0, 0, 0, ...be16(1)], [...be32(0), ...be32(0)], be16(1), be16(16), be16(0), be16(0), be32(rate * 65536), esds);
  const matrix = [...be32(0x00010000), ...be32(0), ...be32(0), ...be32(0), ...be32(0x00010000), ...be32(0), ...be32(0), ...be32(0), ...be32(0x40000000)];
  const build = (mdatOffset: number) => {
    const stbl = mk(
      'stbl',
      mkFull('stsd', 0, be32(1), mp4a),
      mkFull('stts', 0, be32(1), be32(frames), be32(1024)),
      mkFull('stsc', 0, be32(1), be32(1), be32(frames), be32(1)),
      mkFull('stsz', 0, be32(0), be32(frames), ...p.sizes.map(be32)),
      mkFull('stco', 0, be32(1), be32(mdatOffset)),
    );
    const minf = mk('minf', mkFull('smhd', 0, be32(0)), mk('dinf', mkFull('dref', 0, be32(1), mkFull('url ', 1))), stbl);
    const mdia = mk(
      'mdia',
      mkFull('mdhd', 0, be32(0), be32(0), be32(rate), be32(mediaDur), be16(0x55c4), be16(0)),
      mkFull('hdlr', 0, be32(0), ascii('soun'), be32(0), be32(0), be32(0), [0]),
      minf,
    );
    const tkhd = mkFull('tkhd', 7, be32(0), be32(0), be32(1), be32(0), be32(ms), be32(0), be32(0), be16(0), be16(0), be16(0x0100), be16(0), matrix, be32(0), be32(0));
    const mvhd = mkFull('mvhd', 0, be32(0), be32(0), be32(1000), be32(ms), be32(0x00010000), be16(0x0100), new Array(10).fill(0), matrix, new Array(24).fill(0), be32(2));
    return mk('moov', mvhd, mk('trak', tkhd, mdia));
  };
  const ftyp = mk('ftyp', ascii('M4A '), be32(0), ascii('M4A '), ascii('isom'), ascii('mp42'));
  const moovLen = build(0).length;
  const moov = build(ftyp.length + moovLen + 8);
  const samples = bytes.subarray(p.mdatStart, p.mdatEnd);
  const out = new Uint8Array(ftyp.length + moov.length + 8 + samples.length);
  out.set(ftyp, 0);
  out.set(moov, ftyp.length);
  out.set([...be32(8 + samples.length), ...ascii('mdat')], ftyp.length + moov.length);
  out.set(samples, ftyp.length + moov.length + 8);
  // autoconferência: o arquivo reconstruído precisa passar no mesmo validador
  const again = validateM4a(out, limits);
  if (!again.ok) return { ok: false, code: 'audio_invalid', detail: `rebuild:${again.detail}` };
  return { ok: true, bytes: out, durationMs: again.durationMs, sampleRate: rate };
}
