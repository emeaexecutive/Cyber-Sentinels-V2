export type ConsentHistoryFailureKind = "authentication" | "unavailable";

export class ConsentHistoryLoadError extends Error {
  readonly kind: ConsentHistoryFailureKind;

  constructor(kind: ConsentHistoryFailureKind) {
    super("Consent history could not be loaded.");
    this.name = "ConsentHistoryLoadError";
    this.kind = kind;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export async function parseConsentHistoryResponse(response: Response) {
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("json")) {
    throw new ConsentHistoryLoadError(response.status === 401 ? "authentication" : "unavailable");
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ConsentHistoryLoadError("unavailable");
  }

  const body = isRecord(payload) ? payload : null;
  if (!response.ok || body?.ok === false) {
    throw new ConsentHistoryLoadError(
      response.status === 401 || body?.code === "AUTHENTICATION_REQUIRED"
        ? "authentication"
        : "unavailable",
    );
  }

  if (!body || !Array.isArray(body.receipts) || !body.receipts.every(isRecord)) {
    throw new ConsentHistoryLoadError("unavailable");
  }

  return body.receipts;
}
