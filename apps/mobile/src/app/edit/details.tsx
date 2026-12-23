import { Redirect } from 'expo-router';

/**
 * D-34: "Mais sobre você" entrou na tela única "Sobre você" (`/edit/about`). A rota antiga fica
 * só como redirecionamento, para links antigos não caírem em tela vazia.
 */
export default function EditDetailsRedirect() {
  return <Redirect href="/edit/about" />;
}
