import { StyleSheet, Text, View } from 'react-native';
import { BIO_MAX, BIO_RAW_MAX, normalizeText } from '@/lib/profile-extras-rules';
import { ErrorText, Field } from './components';
import { InReviewBadge } from './InReviewBadge';
import { colors, spacing, type } from './theme';

/**
 * Descrição pessoal "Sobre mim" (D-34): até 500 caracteres com contador visível e lido pelo
 * leitor de tela. Conta como o servidor guarda (espaços seguidos viram um). "Em análise" só para
 * o autor (`inReview`, de get_my_profile_extras).
 */
export function BioField({
  value,
  onChange,
  inReview,
}: {
  value: string;
  onChange: (text: string) => void;
  inReview?: boolean;
}) {
  const length = normalizeText(value).length;
  const near = length >= BIO_MAX - 50;
  return (
    <View style={styles.root}>
      <Field
        label="Sobre mim (opcional)"
        value={value}
        onChangeText={onChange}
        multiline
        // QA58 P3-1: o limite de digitação é folgado; quem vale é o texto normalizado (contador)
        maxLength={BIO_RAW_MAX}
        placeholder="Conte um pouco de você: o que gosta de comer, de fazer, o que procura."
        accessibilityHint={`Até ${BIO_MAX} caracteres. Aparece logo abaixo do seu nome. Sem contatos ou redes sociais.`}
        autoCapitalize="sentences"
        testID="bio-input"
      />
      <Text
        testID="bio-counter"
        style={[styles.counter, near && styles.counterNear]}
        accessibilityLabel={`${length} de ${BIO_MAX} caracteres`}
        accessibilityLiveRegion={near ? 'polite' : 'none'}
      >
        {`${length}/${BIO_MAX}`}
      </Text>
      {length > BIO_MAX ? (
        <ErrorText>{`A descrição passou de ${BIO_MAX} caracteres. Encurte para salvar.`}</ErrorText>
      ) : null}
      {inReview ? <InReviewBadge /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.xs },
  counter: { ...type.caption, color: colors.muted, alignSelf: 'flex-end' },
  counterNear: { color: colors.text },
});
