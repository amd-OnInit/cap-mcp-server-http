import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";

export class StdioMcpBridge {
  constructor() {
    this.proc = null;
    this.buffer = "";
    this.pending = new Map();
  }

  start() {
    if (this.proc) {
      return;
    }

    const command = process.env.UI5_MCP_COMMAND || "node";
    const argsRaw = process.env.UI5_MCP_ARGS || "./index.js";
    const args = argsRaw.split(" ").filter(Boolean);

    this.proc = spawn(command, args, {
      stdio: ["pipe", "pipe", "pipe"],
      env: process.env,
      shell: false
    });

    this.proc.stdout.on("data", (chunk) => this.#handleStdout(chunk));
    this.proc.stderr.on("data", (chunk) => {
      const line = chunk.toString("utf8").trim();
      if (line) {
        console.error(`[cap-js-mcp] ${line}`);
      }
    });

    this.proc.on("exit", (code, signal) => {
      console.error(`MCP process exited: code=${code} signal=${signal}`);
      this.proc = null;
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error("MCP process exited unexpectedly"));
      }
      this.pending.clear();
    });
  }

  async send(jsonRpcRequest) {
    this.start();
    const id = jsonRpcRequest.id ?? randomUUID();
    const request = { ...jsonRpcRequest, id };
    const payload = `${JSON.stringify(request)}\n`;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("Timed out waiting for MCP response"));
      }, Number(process.env.MCP_RESPONSE_TIMEOUT_MS || 60000));

      this.pending.set(id, { resolve, reject, timer });
      this.proc.stdin.write(payload, "utf8", (err) => {
        if (err) {
          clearTimeout(timer);
          this.pending.delete(id);
          reject(err);
        }
      });
    });
  }

  #handleStdout(chunk) {
    this.buffer += chunk.toString("utf8");
    const lines = this.buffer.split("\n");
    this.buffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        continue;
      }
      try {
        const message = JSON.parse(trimmed);
        if (message.id === undefined || message.id === null) {
          continue;
        }
        const pending = this.pending.get(message.id);
        if (!pending) {
          continue;
        }
        clearTimeout(pending.timer);
        this.pending.delete(message.id);
        pending.resolve(message);
      } catch (err) {
        console.error(`Failed to parse MCP stdout line: ${trimmed}`);
      }
    }
  }
}
