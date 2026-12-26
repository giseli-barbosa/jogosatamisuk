import { ApiError } from "./api";

const MESSAGES: Record<string, string> = {
  BAD_CREDENTIALS: "Nome, e-mail, senha ou PIN incorretos.",
  BAD_EMAIL: "Informe um e-mail válido.",
  BAD_NAME: "O nome deve ter de 2 a 24 caracteres, sem @.",
  BAD_PASSWORD: "A senha deve ter de 8 a 128 caracteres.",
  BAD_PIN: "O PIN deve ter de 4 a 12 caracteres.",
  EMAIL_TAKEN: "Este e-mail já tem uma conta. Tente entrar.",
  NAME_TAKEN: "Este nome já está em uso. Escolha outro.",
  SIGNUP_CLOSED: "No momento, só cria conta quem tem um convite ou o link de uma sala aberta.",
  INVITE_INVALID: "Convite inválido, expirado ou esgotado.",
  RESET_INVALID: "Este link é inválido, venceu ou já foi usado. Peça outro.",
  CONFIRM_INVALID: "Este link é inválido, venceu ou já foi usado. Entre com a sua senha ou peça outro link.",
  EMAIL_UNVERIFIED: "Falta confirmar o seu e-mail.",
  MASTER_ACCOUNT: "A conta principal do administrador é definida no servidor e não pode ser alterada aqui.",
  OWN_ACCOUNT: "Você não pode fazer isso com a sua própria conta.",
  USER_NOT_FOUND: "Este usuário não existe mais.",
  RATE_LIMITED: "Muitas tentativas. Aguarde um pouco e tente de novo.",
  INVALID_BODY: "Confira os campos e tente de novo.",
  UNAUTHORIZED: "Sua sessão terminou. Entre novamente.",
  FORBIDDEN: "Você não tem permissão para isso.",
  NETWORK: "Sem conexão com o servidor. Tente novamente.",
  UPSTREAM_UNAVAILABLE: "O servidor está indisponível no momento.",
  // Salas
  ROOM_NOT_FOUND: "Esta sala não existe mais. Peça um novo link a quem convidou.",
  ROOM_FULL: "A mesa está cheia e não aceita espectadores.",
  ROOM_LIMIT: "Há salas demais abertas agora. Tente daqui a pouco.",
  MATCH_IN_PROGRESS: "A partida já começou e a sala não aceita espectadores.",
  ALREADY_IN_ROOM: "Você ainda está em outra sala.",
  ADMIN_CLOSED: "A sala foi encerrada pelo administrador.",
  OUT_OF_MATCH: "O anfitrião tirou você desta partida. Espere a próxima ou peça para ele chamar você.",
  KICKED: "O anfitrião removeu você da sala.",
  SPECTATORS_DISABLED: "O anfitrião desativou os espectadores.",
  EMPTY_TTL: "A sala foi fechada por falta de jogadores.",
  SESSION_ENDED: "Sua sessão foi encerrada. Entre novamente.",
  OTHER_TAB: "Você abriu esta sala em outra aba ou aparelho.",
  LEFT_ELSEWHERE: "Você saiu desta sala em outra aba ou aparelho.",
  HOST_ONLY: "Só o anfitrião pode fazer isso.",
  NOT_READY: "Falta alguém se marcar como pronto.",
  OFFLINE: "Sem conexão com o servidor.",
  TIMEOUT: "O servidor não respondeu a tempo.",
};

export function codeText(code: string): string {
  return MESSAGES[code] ?? "Algo deu errado (" + code + "). Tente novamente.";
}

export function errorText(error: unknown): string {
  if (!(error instanceof ApiError)) return "Erro inesperado. Tente novamente.";
  // O texto vem do servidor porque leva o motivo escrito pelo administrador.
  return error.code === "ACCOUNT_DISABLED" ? error.message : codeText(error.code);
}
