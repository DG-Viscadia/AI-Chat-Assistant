import { Router } from "express";
import { requireAuth } from "../middlewares/auth.js";
const r = Router();

r.get("/", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

export default r;
