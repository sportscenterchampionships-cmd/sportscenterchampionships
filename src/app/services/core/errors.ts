/** Error de negocio con mensaje apto para mostrar al usuario. */
export class AppError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AppError';
  }
}

export function toMessage(e: unknown, fallback = 'Ha ocurrido un error. Inténtalo de nuevo.'): string {
  if (e instanceof Error && e.message) return e.message;
  if (typeof e === 'string' && e) return e;
  return fallback;
}
