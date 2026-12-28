// Signatures are kept on-device only (the live receipts table has no
// collector_signature column). Keyed by bill number so Print/Preview can
// still render them.
const LS_SIG_PREFIX = 'ssa_sig_v1:';

export function saveSignature(billNo: string, dataUrl: string | null): void {
  try {
    const key = LS_SIG_PREFIX + billNo.trim();
    if (dataUrl) localStorage.setItem(key, dataUrl);
    else localStorage.removeItem(key);
  } catch {
    // storage full/unavailable — signature simply won't persist
  }
}

export function loadSignature(billNo: string): string | null {
  try {
    return localStorage.getItem(LS_SIG_PREFIX + billNo.trim());
  } catch {
    return null;
  }
}
