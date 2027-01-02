import { createApp } from "./router";
import { loadConfig } from "./config";

const cfg = loadConfig();
const app = createApp(cfg);

app.listen(cfg.port);
console.log(
  JSON.stringify({
    msg: "lpjin_api_started",
    runtime: "bun-elysia",
    port: cfg.port,
    env: cfg.appEnv,
    deepseek_configured: Boolean(cfg.deepseekApiKey),
  }),
);
