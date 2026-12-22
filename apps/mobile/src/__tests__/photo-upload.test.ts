import { uploadPhoto } from '@/lib/onboarding';
import { MIN_PHOTO_BYTES, PhotoUnreadableError } from '@/lib/photo-bytes';
import { pickProfilePhoto, PhotoTooLargeError } from '@/lib/photos';

// Regressão (aparelho real, Expo Go SDK 58): `fetch(file://).arrayBuffer()` gravava objetos de
// 14 bytes no bucket. O envio deve usar os bytes reais lidos pela API `File` do expo-file-system
// e recusar arquivos implausivelmente pequenos antes de chamar o storage.

const mockFiles = new Map<string, Uint8Array>();
const mockUpload = jest.fn();
const mockRemove = jest.fn();
const mockInsert = jest.fn();
/** Fotos já gravadas (o que `listPhotos` devolve do servidor). */
let mockExisting: { id: string; path: string; position: number }[] = [];
/** Erros a devolver nos próximos inserts (fila); vazio = sucesso. */
let mockInsertErrors: ({ code: string; message: string } | null)[] = [];
const globalFetch = jest.fn();

jest.mock('expo-file-system', () => ({
  File: class {
    uri: string;
    constructor(uri: string) {
      this.uri = uri;
    }
    get size() {
      return mockFiles.get(this.uri)?.byteLength ?? 0;
    }
    async bytes() {
      const b = mockFiles.get(this.uri);
      if (!b) throw new Error('arquivo inexistente');
      return b;
    }
  },
}));

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u-sintetico' } } } }) },
    storage: {
      from: () => ({
        upload: (...args: unknown[]) => mockUpload(...args),
        remove: (...args: unknown[]) => mockRemove(...args),
      }),
    },
    from: () => ({
      select: () => ({ order: async () => ({ data: mockExisting, error: null }) }),
      insert: (payload: unknown) => {
        mockInsert(payload);
        const error = mockInsertErrors.shift() ?? null;
        const p = payload as { path: string; position: number };
        return {
          select: () => ({
            single: async () =>
              error
                ? { data: null, error }
                : { data: { id: 'p1', path: p.path, position: p.position }, error: null },
          }),
        };
      },
    }),
  },
}));

const mockSaveAsync = jest.fn();
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: () => ({
      resize: () => ({ renderAsync: async () => ({ saveAsync: mockSaveAsync }) }),
    }),
  },
}));
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: async () => ({
    canceled: false,
    assets: [{ uri: 'file:///galeria.jpg', width: 3000, height: 4000 }],
  }),
}));

function jpeg(length: number): Uint8Array {
  const b = new Uint8Array(length);
  b.set([0xff, 0xd8, 0xff, 0xe0]);
  b[length - 1] = 0xd9;
  return b;
}

beforeAll(() => {
  global.fetch = globalFetch as unknown as typeof fetch;
});

beforeEach(() => {
  mockFiles.clear();
  mockUpload.mockReset().mockResolvedValue({ data: {}, error: null });
  mockRemove.mockReset().mockResolvedValue({ data: [], error: null });
  mockInsert.mockReset();
  mockExisting = [];
  mockInsertErrors = [];
  mockSaveAsync.mockReset();
  globalFetch.mockReset();
});

describe('uploadPhoto', () => {
  it('envia ao storage exatamente os bytes do arquivo local, sem usar fetch', async () => {
    const bytes = jpeg(50_000);
    mockFiles.set('file:///cache/foto.jpg', bytes);

    const row = await uploadPhoto('file:///cache/foto.jpg');

    expect(mockUpload).toHaveBeenCalledTimes(1);
    const [path, body, options] = mockUpload.mock.calls[0];
    expect(path).toMatch(/^u-sintetico\/\d+-0\.jpg$/);
    expect(body).toBe(bytes);
    expect((body as Uint8Array).byteLength).toBe(50_000);
    expect(options).toEqual({ contentType: 'image/jpeg', upsert: false });
    expect(globalFetch).not.toHaveBeenCalled();
    expect(mockInsert).toHaveBeenCalledWith(expect.objectContaining({ path, position: 0 }));
    expect(row.path).toBe(path);
  });

  it('recusa arquivo minúsculo (ex.: 14 bytes) com erro em pt-BR e não chama o storage', async () => {
    mockFiles.set('file:///cache/quebrada.jpg', new Uint8Array(14));

    const promise = uploadPhoto('file:///cache/quebrada.jpg');
    await expect(promise).rejects.toBeInstanceOf(PhotoUnreadableError);
    await expect(promise).rejects.toThrow('Não foi possível ler a foto escolhida');
    expect(mockUpload).not.toHaveBeenCalled();
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('aceita arquivo no limite mínimo e recusa um byte abaixo', async () => {
    mockFiles.set('file:///limite.jpg', jpeg(MIN_PHOTO_BYTES));
    mockFiles.set('file:///abaixo.jpg', jpeg(MIN_PHOTO_BYTES - 1));

    await expect(uploadPhoto('file:///limite.jpg')).resolves.toBeDefined();
    await expect(uploadPhoto('file:///abaixo.jpg')).rejects.toBeInstanceOf(PhotoUnreadableError);
    expect(mockUpload).toHaveBeenCalledTimes(1);
  });

  it('converte falha de leitura do arquivo em PhotoUnreadableError', async () => {
    await expect(uploadPhoto('file:///sumiu.jpg')).rejects.toBeInstanceOf(PhotoUnreadableError);
    expect(mockUpload).not.toHaveBeenCalled();
  });
});

describe('uploadPhoto — posição e falhas (UX-4, GK28-2)', () => {
  beforeEach(() => mockFiles.set('file:///nova.jpg', jpeg(20_000)));

  it('bug do aparelho: com só a foto da posição 2, a nova entra na posição 0', async () => {
    mockExisting = [{ id: 'a', path: 'u-sintetico/a.jpg', position: 2 }];
    const row = await uploadPhoto('file:///nova.jpg');
    expect(mockInsert).toHaveBeenCalledWith(expect.objectContaining({ position: 0 }));
    expect(mockUpload.mock.calls[0][0]).toMatch(/-0\.jpg$/);
    expect(row.position).toBe(0);
  });

  it('usa o primeiro buraco da lista do servidor (0 e 2 ocupadas → 1)', async () => {
    mockExisting = [
      { id: 'a', path: 'u-sintetico/a.jpg', position: 0 },
      { id: 'b', path: 'u-sintetico/b.jpg', position: 2 },
    ];
    await uploadPhoto('file:///nova.jpg');
    expect(mockInsert).toHaveBeenCalledWith(expect.objectContaining({ position: 1 }));
  });

  it('erro do storage → nenhum insert', async () => {
    mockUpload.mockResolvedValue({ data: null, error: { message: 'storage fora' } });
    await expect(uploadPhoto('file:///nova.jpg')).rejects.toEqual({ message: 'storage fora' });
    expect(mockInsert).not.toHaveBeenCalled();
    expect(mockRemove).not.toHaveBeenCalled();
  });

  it('erro no insert → remove o arquivo enviado e propaga o erro', async () => {
    mockInsertErrors = [{ code: '42501', message: 'rls' }];
    await expect(uploadPhoto('file:///nova.jpg')).rejects.toEqual({
      code: '42501',
      message: 'rls',
    });
    const path = mockUpload.mock.calls[0][0];
    expect(mockRemove).toHaveBeenCalledWith([path]);
    expect(mockInsert).toHaveBeenCalledTimes(1);
  });

  it('posição tomada no meio do caminho (23505) → limpa e tenta uma vez com a lista nova', async () => {
    mockInsertErrors = [{ code: '23505', message: 'duplicate key' }];
    const row = await uploadPhoto('file:///nova.jpg');
    expect(mockInsert).toHaveBeenCalledTimes(2);
    expect(mockRemove).toHaveBeenCalledTimes(1);
    expect(row.path).toBe(mockUpload.mock.calls[1][0]);
  });

  it('conflito repetido não entra em laço: desiste na segunda tentativa', async () => {
    mockInsertErrors = [
      { code: '23505', message: 'duplicate key' },
      { code: '23505', message: 'duplicate key' },
    ];
    await expect(uploadPhoto('file:///nova.jpg')).rejects.toMatchObject({ code: '23505' });
    expect(mockInsert).toHaveBeenCalledTimes(2);
    expect(mockRemove).toHaveBeenCalledTimes(2);
  });
});

describe('pickProfilePhoto — checagem de tamanho', () => {
  it('usa o tamanho real do arquivo salvo (sem fetch) e devolve a URI', async () => {
    mockFiles.set('file:///cache/saida.jpg', jpeg(200_000));
    mockSaveAsync.mockResolvedValue({ uri: 'file:///cache/saida.jpg' });

    await expect(pickProfilePhoto()).resolves.toBe('file:///cache/saida.jpg');
    expect(globalFetch).not.toHaveBeenCalled();
  });

  it('recusa foto acima de 5 MB', async () => {
    mockFiles.set('file:///cache/grande.jpg', new Uint8Array(5 * 1024 * 1024 + 1));
    mockSaveAsync.mockResolvedValue({ uri: 'file:///cache/grande.jpg' });

    await expect(pickProfilePhoto()).rejects.toBeInstanceOf(PhotoTooLargeError);
  });

  it('recusa arquivo salvo vazio/minúsculo', async () => {
    mockFiles.set('file:///cache/vazia.jpg', new Uint8Array(14));
    mockSaveAsync.mockResolvedValue({ uri: 'file:///cache/vazia.jpg' });

    await expect(pickProfilePhoto()).rejects.toBeInstanceOf(PhotoUnreadableError);
  });
});
