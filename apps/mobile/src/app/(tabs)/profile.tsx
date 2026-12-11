import { signOut } from '@/lib/auth';
import { Body, PrimaryButton, ScrollScreen, Title } from '@/ui/components';

export default function ProfileScreen() {
  return (
    <ScrollScreen>
      <Title>Seu perfil</Title>
      <Body>
        Edição do perfil, privacidade e exclusão de conta chegam no próximo PR deste marco.
      </Body>
      <PrimaryButton title="Sair" onPress={() => void signOut()} />
    </ScrollScreen>
  );
}
