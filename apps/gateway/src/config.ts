export interface GatewayConfig {
  host: string;
  port: number;
  gatewayToken: string;
  onebotAccessToken: string;
  dbPath: string;
  companionBaseUrl: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): GatewayConfig {
  const host = env.GATEWAY_HOST?.trim() || "127.0.0.1";
  const portRaw = env.GATEWAY_PORT?.trim() || "8080";
  const port = Number(portRaw);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`GATEWAY_PORT must be an integer between 1 and 65535, got "${portRaw}"`);
  }

  const gatewayToken = env.GATEWAY_TOKEN?.trim();
  if (!gatewayToken) {
    throw new Error("GATEWAY_TOKEN is required");
  }

  const onebotAccessToken = env.ONEBOT_ACCESS_TOKEN?.trim();
  if (!onebotAccessToken) {
    throw new Error("ONEBOT_ACCESS_TOKEN is required");
  }

  const dbPath = env.MYCHAT_DB_PATH?.trim() || "./data/mychat.db";
  const companionBaseUrl = env.COMPANION_BASE_URL?.trim() || "http://127.0.0.1:18090";

  return { host, port, gatewayToken, onebotAccessToken, dbPath, companionBaseUrl };
}
