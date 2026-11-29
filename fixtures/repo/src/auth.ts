export interface Session {
  userId: string;
  token: string;
  createdAt: number;
}

const sessions = new Map<string, Session>();

export function login(email: string, password: string): Session | null {
  if (!email || !password) return null;
  // TODO: verify password against the user store.
  const session: Session = { userId: email, token: "tok_" + Date.now(), createdAt: Date.now() };
  sessions.set(session.token, session);
  return session;
}

export function logout(token: string): void {
  sessions.delete(token);
}

export function getSession(token: string): Session | undefined {
  return sessions.get(token);
}
