export const validateEnvironment = (env: Record<string, unknown>): Record<string, unknown> => {
  if (!env.MONGO_URI || String(env.MONGO_URI).trim().length === 0) {
    env.MONGO_URI = 'mongodb://localhost:27017/telehealth-session-orchestrator';
  }

  const reconnectSeconds = Number(env.SESSION_RECONNECT_GRACE_SECONDS ?? 30);
  if (!Number.isFinite(reconnectSeconds) || reconnectSeconds < 5) {
    throw new Error('SESSION_RECONNECT_GRACE_SECONDS must be a number >= 5');
  }

  return env;
};
