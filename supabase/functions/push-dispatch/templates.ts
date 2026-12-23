// Modelos fixos dos avisos (M11-PLANO §1.2, US-78). Sem dependências do Deno: testável no Node.
// O texto é montado SÓ a partir da categoria e do detalhe da tela bloqueada escolhido pela pessoa:
// nunca recebe nome, texto de mensagem, comentário, restaurante ou id (a fila não tem nada disso).
//   'nenhum' (padrão, D-26) → "Novidade no Meet & Eat" para qualquer evento;
//   'tipo'   (opção da pessoa) → diz o tipo do evento, sem quem nem o quê.
// Surpresa usa o MESMO texto de reserva/encontro (D-20: o convidado nunca descobre a surpresa pelo aviso).

export type Category = 'match' | 'mensagem' | 'curtida' | 'jogo' | 'reserva' | 'surpresa';
export type LockScreenDetail = 'nenhum' | 'tipo';

export const CATEGORIES: readonly Category[] = ['match', 'mensagem', 'curtida', 'jogo', 'reserva', 'surpresa'];

export const APP_TITLE = 'Meet & Eat';
export const GENERIC_BODY = 'Novidade no Meet & Eat';

const TYPE_BODY: Record<Category, string> = {
  match: 'Você tem um novo match',
  mensagem: 'Você tem uma nova mensagem',
  curtida: 'Alguém comentou no seu perfil',
  jogo: 'Há uma novidade no jogo de perguntas',
  reserva: 'Seu encontro teve uma atualização',
  surpresa: 'Seu encontro teve uma atualização',
};

// Canais Android (M11-P2 cria no app): a pessoa silencia cada um nas configurações do sistema
const CHANNEL: Record<Category, string> = {
  match: 'matches',
  curtida: 'matches',
  mensagem: 'conversas',
  jogo: 'conversas',
  reserva: 'encontros',
  surpresa: 'encontros',
};

// Rotas internas do app (expo-router). Só caminhos fixos, nunca com id.
const ROUTE: Record<Category, string> = {
  match: '/matches',
  mensagem: '/matches',
  jogo: '/matches',
  reserva: '/matches',
  surpresa: '/matches',
  curtida: '/',
};

// O tag/collapse_key junta no aparelho avisos da mesma categoria (o novo substitui o anterior).
// Surpresa e reserva compartilham a chave 'encontro' para que a surpresa não se distinga no aparelho.
const COLLAPSE: Record<Category, string> = {
  match: 'match',
  curtida: 'curtida',
  mensagem: 'mensagem',
  jogo: 'jogo',
  reserva: 'encontro',
  surpresa: 'encontro',
};

export const isCategory = (v: unknown): v is Category =>
  typeof v === 'string' && (CATEGORIES as readonly string[]).includes(v);

export const normalizeDetail = (v: unknown): LockScreenDetail => (v === 'tipo' ? 'tipo' : 'nenhum');

export interface NotificationText {
  title: string;
  body: string;
}

export const notificationText = (category: Category, detail: LockScreenDetail): NotificationText => ({
  title: APP_TITLE,
  body: detail === 'tipo' ? TYPE_BODY[category] : GENERIC_BODY,
});

// Mensagem FCM HTTP v1 (projects.messages.send). Chaves permitidas (US-78 b + M11P1-07):
// message.token, notification.{title,body}, android.{collapse_key,ttl,notification.{channel_id,tag}}, data.route.
export interface FcmMessage {
  message: {
    token: string;
    notification: NotificationText;
    android: {
      collapse_key: string;
      ttl: string;
      notification: { channel_id: string; tag: string };
    };
    data: { route: string };
  };
}

export const buildFcmMessage = (token: string, category: Category, detail: LockScreenDetail): FcmMessage => ({
  message: {
    token,
    notification: notificationText(category, detail),
    android: {
      collapse_key: COLLAPSE[category],
      // aviso velho não serve: o FCM descarta depois de 24 h sem entregar
      ttl: '86400s',
      notification: { channel_id: CHANNEL[category], tag: COLLAPSE[category] },
    },
    data: { route: ROUTE[category] },
  },
});
