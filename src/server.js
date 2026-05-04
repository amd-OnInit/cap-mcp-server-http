import dotenv from "dotenv";
import express from "express";
import { StdioMcpBridge } from "./stdioBridge.js";
import { requireAuth } from "./auth.js";

dotenv.config();
const app = express();
const bridge = new StdioMcpBridge();
const port = Number(process.env.PORT || 3000);
const requiredScope = process.env.REQUIRED_SCOPE || null;

app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "cap-js-mcp-server" });
});

app.post("/mcp", requireAuth(requiredScope), async (req, res) => {
  try {
    if (!req.body || typeof req.body !== "object") {
      return res.status(400).json({ error: "Invalid JSON-RPC body" });
    }
    const response = await bridge.send(req.body);
    return res.json(response);
  } catch (err) {
    return res.status(500).json({ error: "MCP request failed", details: err.message });
  }
});

app.listen(port, () => {
  console.log(`cap-js-mcp-server listening on port ${port}`);
});
