import { router } from 'expo-router';

/** "Voltar" do cabeçalho do cadastro só quando há tela anterior na pilha (retomada cai direto no passo). */
export function stepBack(): (() => void) | undefined {
  return typeof router.canGoBack === 'function' && router.canGoBack()
    ? () => router.back()
    : undefined;
}
