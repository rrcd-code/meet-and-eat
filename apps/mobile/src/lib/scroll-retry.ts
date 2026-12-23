/**
 * Nova tentativa do `scrollToIndex` quando o item ainda não foi medido (FlatList
 * `onScrollToIndexFailed`). Chega perto pelo tamanho médio e tenta de novo UMA vez por índice, depois
 * de `delay` ms; se falhar outra vez, fica perto (sem laço). `cancel` limpa o timer (sair da tela).
 * Puro, sem React: testável com timers falsos (QA #54 P3-1).
 */
export interface ScrollRetryTarget {
  scrollToOffset: (offset: number) => void;
  scrollToIndex: (index: number) => void;
}

export function createScrollRetry(target: () => ScrollRetryTarget | null, delay = 120) {
  const retried = new Set<number>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  return {
    onFailed({ index, averageItemLength }: { index: number; averageItemLength: number }) {
      target()?.scrollToOffset(averageItemLength * index);
      if (retried.has(index)) return;
      retried.add(index);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        target()?.scrollToIndex(index);
      }, delay);
    },
    /** Um pedido novo de rolagem (outro toque) pode tentar de novo. */
    reset() {
      retried.clear();
    },
    cancel() {
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}
