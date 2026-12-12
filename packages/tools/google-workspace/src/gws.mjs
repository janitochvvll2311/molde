const DEFAULT_GWS_TIMEOUT_MS = 120_000;

function positiveIntFromEnv(value, fallback) {
  const text = value?.trim();
  if (!text) return fallback;
  const parsed = Number(text);
  return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : fallback;
}

/** Deadline for one `gws` invocation. */
export function gwsTimeoutMs(env = Bun.env) {
  return positiveIntFromEnv(env.MOLDE_GWS_TIMEOUT_MS, DEFAULT_GWS_TIMEOUT_MS);
}

export function gwsCall(service, resource, method, params = null, body = null, options = {}) {
  const args = ["gws", service, resource, method];
  if (params) args.push("--params", JSON.stringify(params));
  if (body) args.push("--json", JSON.stringify(body));
  args.push("--format", "json");

  const env = options.env ?? Bun.env;
  const timeout = options.timeoutMs ?? gwsTimeoutMs(env);
  const proc = (() => {
    try {
      return Bun.spawnSync(args, { stdout: "pipe", stderr: "pipe", timeout, env });
    } catch (error) {
      throw new Error(`No pude ejecutar gws: ${error.message}`);
    }
  })();

  if (proc.signalCode) {
    const reason = proc.signalCode === "SIGTERM" ? `timeout de ${timeout}ms` : `señal ${proc.signalCode}`;
    throw new Error(`gws terminó por ${reason}`);
  }
  if (proc.exitCode !== 0) {
    const detail = proc.stderr.toString().trim() || `gws terminó con código ${proc.exitCode}`;
    throw new Error(detail);
  }
  const text = proc.stdout.toString().trim();
  return text ? JSON.parse(text) : null;
}

export function getDoc(documentId, options) {
  return gwsCall("docs", "documents", "get", { documentId, includeTabsContent: true }, null, options);
}

export function batchUpdate(documentId, requests, options) {
  return gwsCall("docs", "documents", "batchUpdate", { documentId }, { requests }, options);
}
