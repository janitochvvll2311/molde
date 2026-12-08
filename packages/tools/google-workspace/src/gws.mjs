export function gwsCall(service, resource, method, params = null, body = null) {
  const args = ["gws", service, resource, method];
  if (params) args.push("--params", JSON.stringify(params));
  if (body) args.push("--json", JSON.stringify(body));
  args.push("--format", "json");

  const proc = (() => {
    try {
      return Bun.spawnSync(args, { stdout: "pipe", stderr: "pipe" });
    } catch (error) {
      throw new Error(`No pude ejecutar gws: ${error.message}`);
    }
  })();
  if (proc.exitCode !== 0) {
    const detail = proc.stderr.toString().trim() || `gws terminó con código ${proc.exitCode}`;
    throw new Error(detail);
  }
  const text = proc.stdout.toString().trim();
  return text ? JSON.parse(text) : null;
}

export function getDoc(documentId) {
  return gwsCall("docs", "documents", "get", { documentId, includeTabsContent: true });
}

export function batchUpdate(documentId, requests) {
  return gwsCall("docs", "documents", "batchUpdate", { documentId }, { requests });
}
