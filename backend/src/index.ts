import { createApp } from "./app";

// Entry point Vercel Bun Runtime (tanpa .listen(); Vercel menangani routing serverless secara native)
const app = createApp();

export default app;
