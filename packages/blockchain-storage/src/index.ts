export { STORAGE_FORMAT_VERSION } from './codec.js';
export {
  decodeBlock,
  decodeBlockLine,
  decodeSnapshot,
  encodeBlock,
  encodeBlockLine,
  encodeSnapshot,
  type DecodedSnapshot
} from './codec.js';

export { StorageError, type StorageErrorCode } from './errors.js';

export {
  FileChainStore,
  type FileChainStoreOptions,
  type OpenedChain,
  type RecoveryReport,
  type TransactionLocation
} from './file-chain-store.js';
