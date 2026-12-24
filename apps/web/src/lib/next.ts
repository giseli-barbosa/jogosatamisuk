/** Só aceita voltar para páginas deste site, nunca para um endereço externo. */
export function safeNext(raw: string | string[] | undefined): string {
  const value = typeof raw === "string" ? raw : "";
  return /^\/(entrar|sala|salao|perfil|ranking|admin)(?![\w-])[\w\-/?=&]*$/.test(value) ? value : "/salao";
}

export function withNext(path: string, next: string): string {
  return next === "/salao" ? path : path + "?next=" + encodeURIComponent(next);
}
