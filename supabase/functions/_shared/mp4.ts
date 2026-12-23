// Validação do áudio do perfil sem transcodificar (D-21 US-53, D21-05). Lê o contêiner MP4/M4A:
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
  maxMdat: 4,
} as const;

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
  if (dsi.next - dsi.body < 2) throw new Invalid('esds_asc');
  const bits = (r.u8(dsi.body) << 24) | (r.u8(dsi.body + 1) << 16) | ((dsi.next - dsi.body > 2 ? r.u8(dsi.body + 2) : 0) << 8)
    | (dsi.next - dsi.body > 3 ? r.u8(dsi.body + 3) : 0);
  const aot = (bits >>> 27) & 0x1f;
  if (aot !== 2) throw new Invalid('codec_not_aac_lc');
  const index = (bits >>> 23) & 0x0f;
  let rate: number;
  let channel: number;
  if (index === 0x0f) {
    // frequência explícita (24 bits) — aceita só se for uma das taxas permitidas
    if (dsi.next - dsi.body < 5) throw new Invalid('esds_asc');
    rate = ((bits >>> 0) & 0x7fffff) * 2 + (r.u8(dsi.body + 4) >> 7);
    channel = (r.u8(dsi.body + 4) >> 3) & 0x0f;
  } else {
    rate = ASC_RATES[index] ?? 0;
    channel = (bits >>> 19) & 0x0f;
  }
  if (channel !== 1) throw new Invalid('asc_channels');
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
  const { realSec, sttsSec, mdhdSec, mvhdSec, sampleRate, audioKbps } = parsed;
  // a duração real vem da tabela de amostras: mvhd adulterado não esconde um arquivo longo
  if (realSec > limits.maxSec || sttsSec > limits.maxSec) return { ok: false, code: 'audio_too_long', detail: `${realSec}s` };
  if (realSec < limits.minSec) return { ok: false, code: 'audio_too_short', detail: `${realSec}s` };
  if (bytes.length > limits.maxBytes) return { ok: false, code: 'audio_too_large', detail: `${bytes.length}B` };
  for (const [name, d] of [
    ['mvhd', mvhdSec],
    ['mdhd', mdhdSec],
    ['stts', sttsSec],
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
  const ftyp = top[0];
  const brands = [fourcc(bytes, ftyp.payload)];
  for (let p = ftyp.payload + 8; p + 4 <= ftyp.end; p += 4) brands.push(fourcc(bytes, p));
  if (!brands.some((b) => BRANDS.includes(b))) throw new Invalid('brand');
  const moov = only(top, 'moov');
  const mdats = top.filter((x) => x.type === 'mdat');
  if (mdats.length === 0) throw new Invalid('mdat_missing');
  if (mdats.length > limits.maxMdat) throw new Invalid('mdat_count');

  const moovKids = children(r, moov.payload, moov.end);
  const mvhd = headerDuration(r, only(moovKids, 'mvhd'));
  const trak = only(moovKids, 'trak'); // uma única faixa
  const mdia = only(children(r, trak.payload, trak.end), 'mdia');
  const mdiaKids = children(r, mdia.payload, mdia.end);
  const mdhd = headerDuration(r, only(mdiaKids, 'mdhd'));
  const hdlr = only(mdiaKids, 'hdlr');
  if (fourcc(bytes, hdlr.payload + 8) !== 'soun') throw new Invalid('not_audio');
  const minf = only(mdiaKids, 'minf');
  const stbl = only(children(r, minf.payload, minf.end), 'stbl');
  const st = children(r, stbl.payload, stbl.end);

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
  for (let i = 0; i < sttsN; i++) {
    const count = r.u32(stts.payload + 8 + i * 8);
    frames += count;
    const delta = r.u32(stts.payload + 12 + i * 8);
    // AAC-LC: cada quadro tem 1024 amostras (no timescale = taxa)
    if (delta !== 1024) throw new Invalid('stts_delta');
    deltas += count * delta;
  }
  if (frames === 0 || frames > limits.maxEntries) throw new Invalid('stts_frames');

  // stsz: mesmo nº de amostras
  const stsz = only(st, 'stsz');
  const fixed = r.u32(stsz.payload + 4);
  const count = r.u32(stsz.payload + 8);
  if (count !== frames) throw new Invalid('stsz_stts_mismatch');
  const sizeOf = (i: number): number => (fixed !== 0 ? fixed : r.u32(stsz.payload + 12 + i * 4));
  if (fixed === 0) r.need(stsz.payload + 12, count * 4);
  let audioBytes = 0;
  for (let i = 0; i < count; i++) audioBytes += sizeOf(i);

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
  const ranges = mdats.map((m) => [m.payload, m.end] as const);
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
    if (!ranges.some(([a, b]) => start >= a && start + size <= b)) throw new Invalid('chunk_outside_mdat');
  }
  if (sample !== count) throw new Invalid('stsc_samples');

  return {
    sampleRate,
    realSec: (frames * 1024) / sampleRate,
    audioKbps: (audioBytes * 8) / ((frames * 1024) / sampleRate) / 1000,
    sttsSec: deltas / mdhd.timescale,
    mdhdSec: mdhd.duration / mdhd.timescale,
    mvhdSec: mvhd.duration / mvhd.timescale,
  };
}
