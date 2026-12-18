import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** `true` quando o usuário ativou "Remover animações" / "Reduzir movimento" no sistema. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => active && setReduced(v))
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      active = false;
      sub?.remove();
    };
  }, []);

  return reduced;
}
