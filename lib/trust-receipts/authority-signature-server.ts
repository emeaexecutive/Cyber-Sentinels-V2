import "server-only";
import { signAuthorityReceipt } from "./authority-signature";
import { authorityReceiptSigningKey } from "./authority-signature-key";

export async function attachAuthorityReceiptSignature(receipt: Record<string, unknown>, tenantId: string, receiptId: string) {
  const key = await authorityReceiptSigningKey(tenantId);
  if (!key) return { ...receipt, cryptographic_verification: { status: "NOT_CONFIGURED" as const } };
  return { ...receipt, cryptographic_verification: { status: "SIGNED" as const,
    proof: signAuthorityReceipt(receipt, { tenantId, receiptId, ...key }) } };
}
