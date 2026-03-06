export interface AppConfiguration {
  port: number;
  mongoUri: string;
  session: {
    reconnectGraceSeconds: number;
  };
}

export default (): AppConfiguration => ({
  port: Number(process.env.PORT ?? 3000),
  mongoUri:
    process.env.MONGO_URI ?? 'mongodb://localhost:27017/telehealth-session-orchestrator',
  session: {
    reconnectGraceSeconds: Number(process.env.SESSION_RECONNECT_GRACE_SECONDS ?? 30),
  },
});
