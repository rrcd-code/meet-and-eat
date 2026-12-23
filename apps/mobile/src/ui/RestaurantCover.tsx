import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { coverFor } from './coverFor';
import { useCoverUrl } from './useCoverUrl';

export interface RestaurantCoverProps {
  /** Id do restaurante (escolhe a ilustração quando não há foto). */
  id: string;
  /** Caminho da capa no bucket privado (`cover_path`); null/ausente = ilustrada. */
  coverPath?: string | null;
  style?: StyleProp<ViewStyle>;
  /** Por cima da capa (inicial, selo, marca de escolhido); a função recebe se há foto. */
  children?: ReactNode | ((hasPhoto: boolean) => ReactNode);
  testID?: string;
}

/**
 * Capa do restaurante (M10-B): a ilustrada (DS-03) sempre por baixo e, se houver capa atual
 * assinável, a foto por cima. Foto oculta, trocada, sem rede ou com erro → só a ilustrada.
 * A foto é decorativa: o nome do restaurante já está no rótulo do cartão.
 */
export function RestaurantCover({ id, coverPath, style, children, testID }: RestaurantCoverProps) {
  const cover = coverFor(id);
  const { uri, onError } = useCoverUrl(coverPath);
  return (
    <LinearGradient
      colors={cover.colors}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={style}
      testID={testID}
    >
      {uri ? (
        <Image
          // cacheKey pelo caminho: renovar o link não baixa a imagem de novo. Só em memória
          // (QA #49 P3-3): capa ocultada pelo admin não fica gravada em disco no aparelho
          source={{ uri, cacheKey: `restaurant-cover:${coverPath}` }}
          cachePolicy="memory"
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          onError={onError}
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          testID={testID ? `${testID}-photo` : 'restaurant-cover-photo'}
        />
      ) : null}
      {typeof children === 'function' ? children(!!uri) : children}
    </LinearGradient>
  );
}
