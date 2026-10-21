/** Machine-readable storage failure reasons, so callers never parse messages. */
export type StorageErrorCode =
  /** The data directory could not be created or read. */
  | 'directory_unavailable'
  /** Another live process holds the write lock for this directory. */
  | 'lock_held'
  /** A stored record is not valid JSON or not a well-formed block/state. */
  | 'corrupt_record'
  /** Stored blocks do not form a continuous chain (hash or height gap). */
  | 'continuity_broken'
  /** The stored chain belongs to a different chain id or genesis configuration. */
  | 'chain_mismatch'
  /** A commit was refused because the block or state did not match the stored head. */
  | 'commit_rejected';

export class StorageError extends Error {
  readonly code: StorageErrorCode;
  readonly detail: string;

  constructor(code: StorageErrorCode, detail: string) {
    super(`[${code}] ${detail}`);
    this.name = 'StorageError';
    this.code = code;
    this.detail = detail;
  }
}
