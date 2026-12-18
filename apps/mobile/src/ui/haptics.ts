import * as Haptics from 'expo-haptics';

export type HapticKind = 'none' | 'light' | 'medium' | 'selection' | 'success' | 'error';

/**
 * Retorno tátil "dispara e esquece". Nunca bloqueia a ação nem lança erro
 * (aparelho sem motor de vibração, web ou teste).
 */
export function haptic(kind: HapticKind): void {
  if (kind === 'none') return;
  try {
    let p: Promise<void> | undefined;
    if (kind === 'light') p = Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    else if (kind === 'medium') p = Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    else if (kind === 'selection') p = Haptics.selectionAsync();
    else if (kind === 'success')
      p = Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    else p = Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    p?.catch(() => undefined);
  } catch {
    // sem háptico disponível: segue sem retorno tátil
  }
}
