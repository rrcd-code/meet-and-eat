// Utilitários dos testes: chave RSA gerada na hora e conta de serviço SINTÉTICA (nenhuma credencial real).

const b64 = (buf: ArrayBuffer) => {
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s);
};

export const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

export const makeKeys = async () => {
  const pair = (await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
  const body = b64(pkcs8).replace(/(.{64})/g, '$1\n');
  const pem = `-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----\n`;
  return { pem, publicKey: pair.publicKey };
};

export const fakeServiceAccountJson = (pem: string) =>
  JSON.stringify({
    type: 'service_account',
    project_id: 'meet-and-eat-teste',
    private_key_id: 'sintetico',
    private_key: pem,
    client_email: 'push@meet-and-eat-teste.iam.gserviceaccount.com',
    token_uri: 'https://oauth2.googleapis.com/token',
  });
