import { Elysia } from "elysia";
import { createApp } from "./router";

// Entry point Vercel Bun Runtime (mengimpor Elysia langsung sesuai deteksi Vercel)
const app = new Elysia().use(createApp());

export default app;
