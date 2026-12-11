import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Localmente (vite dev e vite preview), o painel pode falar com o Supabase local pelo próprio
// endereço (VITE_SUPABASE_URL=same-origin): o Vite repassa /auth, /rest etc.
// Isso evita bloqueios entre portas em navegadores embutidos.
const SUPABASE_PATHS = ['/auth/v1', '/rest/v1', '/storage/v1', '/functions/v1', '/realtime/v1'];

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  if (command === 'build' && env.VITE_SUPABASE_URL?.trim() === 'same-origin') {
    // same-origin só funciona com o proxy local (vite dev/preview); em produção não há proxy.
    throw new Error(
      'VITE_SUPABASE_URL=same-origin é só para uso local. Defina a URL real do Supabase para o build.',
    );
  }
  const target = env.SUPABASE_PROXY_TARGET || 'http://127.0.0.1:54321';
  return {
    plugins: [react()],
    server: {
      proxy: Object.fromEntries(
        SUPABASE_PATHS.map((path) => [path, { target, changeOrigin: true, ws: true }]),
      ),
    },
  };
});
