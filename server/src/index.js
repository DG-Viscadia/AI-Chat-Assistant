import express from "express";
import cors from "cors";
import dotenv from "dotenv";

import health from "./routes/health.js";
import whoami from "./routes/whoami.js";

dotenv.config();

const app = express();
app.use(express.json());

const allowed = (process.env.ALLOWED_ORIGIN || "http://localhost:5173")
  .split(",")
  .map(s => s.trim())
  .filter(Boolean);

app.use(cors({ origin: allowed, credentials: true }));

app.use("/health", health);
app.use("/whoami", whoami);

app.get("/", (_req, res) => res.json({ ok: true }));

const port = process.env.PORT || 3001;
app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});
