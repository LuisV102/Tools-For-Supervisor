import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
} from 'firebase/firestore';
import {
  CLOUD_ENCRYPTION_SCHEME,
  decryptEnvelopeToUtf8,
  encryptUtf8ToEnvelope,
  splitUtf8IntoShards,
  type EncryptedEnvelope,
} from './cloudCrypto';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  testConnection,
} from './firebaseClient';

export const DEFAULT_WORKSPACE_ID = 'ei_suite_main';
const WORKSPACE_ID_PATTERN = /^[a-zA-Z0-9_-]{2,64}$/;
const MAX_CHUNKS_QUERY = 150;

export type CloudChunkType =
  | 'roles'
  | 'drawing_meta'
  | 'drawing_rows'
  | 'vault_catalog'
  | 'audit_meta';

export interface CloudSyncBundle {
  format: 'ei-cloud-sync-v1';
  exportedAt: string;
  roles: unknown[];
  drawingSync: {
    disciplines: unknown[];
    rows: Array<{ discipline: string } & Record<string, unknown>>;
    suggestions: unknown[];
    generatedAt: string;
    lastScanSummary?: unknown;
  };
  vaultCatalog: unknown[];
  auditSummary: {
    activeCount: number;
    archivedFiles: number;
    intact: boolean;
    tipHash: string;
  };
}

export interface CloudWorkspaceSummary {
  exists: boolean;
  workspaceId: string;
  name: string;
  lastSyncRevision: number;
  lastChunkCount: number;
  totalCipherBytes: number;
  updatedAtIso: string | null;
}

function sanitizeWorkspaceId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  if (!WORKSPACE_ID_PATTERN.test(cleaned)) {
    throw new Error('Mã Workspace cần 2–64 ký tự chữ không dấu, số, _ hoặc -.');
  }
  return cleaned;
}

function sanitizeScopeKey(raw: string): string {
  const cleaned = String(raw || 'main').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
  return cleaned || 'main';
}

function timestampToIso(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    try {
      return (value as Timestamp).toDate().toISOString();
    } catch {
      return null;
    }
  }
  return null;
}

export function subscribeCloudAuth(
  callback: (state: { ready: boolean; user: User | null }) => void,
): () => void {
  void testConnection();
  return onAuthStateChanged(auth, (user) => {
    callback({ ready: true, user });
  });
}

async function ensurePrivateProfile(user: User): Promise<void> {
  if (!user.email || !user.emailVerified) return;
  const path = `users/${user.uid}/profile/info`;
  const ref = doc(db, 'users', user.uid, 'profile', 'info');
  try {
    const snap = await getDoc(ref);
    const displayName = (user.displayName || user.email.split('@')[0] || 'User').slice(0, 120);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email: user.email.slice(0, 160),
        displayName,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        email: user.email.slice(0, 160),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    // Profile sync errors are non-blocking for sign-in UX, but still logged structurally.
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function signInCloudGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  await ensurePrivateProfile(cred.user).catch(() => {
    // Allow user to proceed; workspace rules enforce verified identity strictly.
  });
  return cred.user;
}

export async function signOutCloudGoogle(): Promise<void> {
  await signOut(auth);
}

export async function fetchCloudWorkspaceSummary(
  rawWorkspaceId = DEFAULT_WORKSPACE_ID,
): Promise<CloudWorkspaceSummary> {
  const workspaceId = sanitizeWorkspaceId(rawWorkspaceId);
  const path = `workspaces/${workspaceId}`;
  try {
    const snap = await getDoc(doc(db, 'workspaces', workspaceId));
    if (!snap.exists()) {
      return {
        exists: false,
        workspaceId,
        name: 'EI Automation Suite',
        lastSyncRevision: 0,
        lastChunkCount: 0,
        totalCipherBytes: 0,
        updatedAtIso: null,
      };
    }
    const data = snap.data();
    return {
      exists: true,
      workspaceId,
      name: typeof data.name === 'string' ? data.name : 'EI Automation Suite',
      lastSyncRevision: typeof data.lastSyncRevision === 'number' ? data.lastSyncRevision : 0,
      lastChunkCount: typeof data.lastChunkCount === 'number' ? data.lastChunkCount : 0,
      totalCipherBytes: typeof data.totalCipherBytes === 'number' ? data.totalCipherBytes : 0,
      updatedAtIso: timestampToIso(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

interface PreparedChunk {
  chunkId: string;
  chunkType: CloudChunkType;
  scopeKey: string;
  shardIndex: number;
  totalShards: number;
  envelope: EncryptedEnvelope;
}

async function prepareShardedChunks(
  chunkType: CloudChunkType,
  scopeKey: string,
  payload: unknown,
  passphrase: string,
): Promise<PreparedChunk[]> {
  const cleanScope = sanitizeScopeKey(scopeKey);
  const rawText = JSON.stringify(payload);
  const shards = splitUtf8IntoShards(rawText);
  if (shards.length > 99) {
    throw new Error(`Nhóm dữ liệu ${cleanScope} quá lớn để chia shard đám mây.`);
  }
  const results: PreparedChunk[] = [];
  for (let i = 0; i < shards.length; i += 1) {
    const envelope = await encryptUtf8ToEnvelope(shards[i], passphrase);
    const suffix = shards.length === 1 ? '' : `_${String(i).padStart(2, '0')}`;
    const chunkId = `${chunkType}_${cleanScope}${suffix}`.slice(0, 80);
    results.push({
      chunkId,
      chunkType,
      scopeKey: cleanScope,
      shardIndex: i,
      totalShards: shards.length,
      envelope,
    });
  }
  return results;
}

export async function pushEncryptedCloudBundle(
  rawWorkspaceId: string,
  passphrase: string,
  bundle: CloudSyncBundle,
): Promise<CloudWorkspaceSummary> {
  const user = auth.currentUser;
  if (!user || !user.email || !user.emailVerified) {
    throw new Error('Vui lòng đăng nhập tài khoản Google đã xác minh trước khi đồng bộ đám mây.');
  }
  if (passphrase.length < 8) {
    throw new Error('Mật khẩu mã hóa đám mây cần tối thiểu 8 ký tự.');
  }
  const workspaceId = sanitizeWorkspaceId(rawWorkspaceId);

  // 1. Encrypt all structured slices client-side before touching Firestore.
  const prepared: PreparedChunk[] = [];
  prepared.push(...(await prepareShardedChunks('roles', 'all', bundle.roles, passphrase)));

  const { rows: allRows, ...drawingMeta } = bundle.drawingSync;
  prepared.push(...(await prepareShardedChunks('drawing_meta', 'meta', drawingMeta, passphrase)));

  const rowsByDiscipline = new Map<string, Array<{ discipline: string } & Record<string, unknown>>>();
  for (const row of allRows || []) {
    const disc = sanitizeScopeKey(String(row.discipline || 'OTHER').toUpperCase());
    const list = rowsByDiscipline.get(disc) || [];
    list.push(row);
    rowsByDiscipline.set(disc, list);
  }
  for (const [disc, rows] of rowsByDiscipline.entries()) {
    prepared.push(...(await prepareShardedChunks('drawing_rows', disc, rows, passphrase)));
  }

  prepared.push(...(await prepareShardedChunks('vault_catalog', 'index', bundle.vaultCatalog, passphrase)));
  prepared.push(...(await prepareShardedChunks('audit_meta', 'summary', bundle.auditSummary, passphrase)));

  const totalCipherBytes = prepared.reduce((acc, c) => acc + c.envelope.ciphertextB64.length, 0);

  // 2. Ensure workspace root and owner member doc exist.
  const wsPath = `workspaces/${workspaceId}`;
  const wsRef = doc(db, 'workspaces', workspaceId);
  let nextRevision = 1;
  let wsExists = false;
  try {
    const wsSnap = await getDoc(wsRef);
    wsExists = wsSnap.exists();
    if (!wsExists) {
      await setDoc(wsRef, {
        workspaceId,
        name: 'EI Automation Suite',
        ownerId: user.uid,
        encryptionScheme: CLOUD_ENCRYPTION_SCHEME,
        lastSyncRevision: 0,
        lastChunkCount: 0,
        totalCipherBytes: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const prevRev = wsSnap.data()?.lastSyncRevision;
      nextRevision = typeof prevRev === 'number' ? prevRev + 1 : 1;
    }
  } catch (error) {
    handleFirestoreError(error, wsExists ? OperationType.GET : OperationType.CREATE, wsPath);
  }

  const memberPath = `workspaces/${workspaceId}/members/${user.uid}`;
  const memberRef = doc(db, 'workspaces', workspaceId, 'members', user.uid);
  try {
    const memberSnap = await getDoc(memberRef);
    if (!memberSnap.exists()) {
      await setDoc(memberRef, {
        uid: user.uid,
        email: user.email.slice(0, 160),
        memberRole: 'owner',
        addedByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-owner editors may already have membership managed by an admin.
  }

  // 3. List existing chunk IDs so we can verify passphrase, preserve immutable fields, and clean stale shards.
  const chunksColPath = `workspaces/${workspaceId}/chunks`;
  const existingIds = new Set<string>();
  let sampleExistingChunk: StoredCloudChunkDoc | null = null;
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'workspaces', workspaceId, 'chunks'), limit(MAX_CHUNKS_QUERY)),
    );
    for (const d of existingSnap.docs) {
      existingIds.add(d.id);
      if (!sampleExistingChunk) {
        sampleExistingChunk = d.data() as StoredCloudChunkDoc;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, chunksColPath);
  }

  // Prevent accidentally overwriting an existing cloud snapshot with a different passphrase.
  if (sampleExistingChunk) {
    try {
      await decryptEnvelopeToUtf8(sampleExistingChunk, passphrase);
    } catch {
      throw new Error(
        'Mật khẩu đồng bộ không khớp với bản đang lưu trên Workspace này nên hệ thống đã chặn ghi đè. Hãy nhập đúng mật khẩu cũ hoặc đổi sang Mã Workspace mới.',
      );
    }
  }

  // 4. Write encrypted chunks.
  const nextIds = new Set<string>();
  for (const chunk of prepared) {
    nextIds.add(chunk.chunkId);
    const chunkPath = `workspaces/${workspaceId}/chunks/${chunk.chunkId}`;
    const chunkRef = doc(db, 'workspaces', workspaceId, 'chunks', chunk.chunkId);
    try {
      if (existingIds.has(chunk.chunkId)) {
        await updateDoc(chunkRef, {
          shardIndex: chunk.shardIndex,
          totalShards: chunk.totalShards,
          kdfIterations: chunk.envelope.kdfIterations,
          saltB64: chunk.envelope.saltB64,
          ivB64: chunk.envelope.ivB64,
          ciphertextB64: chunk.envelope.ciphertextB64,
          sha256: chunk.envelope.sha256,
          plainBytes: chunk.envelope.plainBytes,
          revision: nextRevision,
          updatedByUid: user.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(chunkRef, {
          chunkId: chunk.chunkId,
          chunkType: chunk.chunkType,
          scopeKey: chunk.scopeKey,
          shardIndex: chunk.shardIndex,
          totalShards: chunk.totalShards,
          cipherAlg: chunk.envelope.cipherAlg,
          kdfIterations: chunk.envelope.kdfIterations,
          saltB64: chunk.envelope.saltB64,
          ivB64: chunk.envelope.ivB64,
          ciphertextB64: chunk.envelope.ciphertextB64,
          sha256: chunk.envelope.sha256,
          plainBytes: chunk.envelope.plainBytes,
          revision: nextRevision,
          ownerId: user.uid,
          updatedByUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(
        error,
        existingIds.has(chunk.chunkId) ? OperationType.UPDATE : OperationType.CREATE,
        chunkPath,
      );
    }
  }

  // 5. Remove stale chunk shards no longer present (owner/admin permitted).
  for (const oldId of existingIds) {
    if (nextIds.has(oldId)) continue;
    const oldPath = `workspaces/${workspaceId}/chunks/${oldId}`;
    try {
      await deleteDoc(doc(db, 'workspaces', workspaceId, 'chunks', oldId));
    } catch {
      // Ignore if current editor lacks delete privilege on stale shards.
    }
    void oldPath;
  }

  // 6. Update workspace summary counter.
  try {
    await updateDoc(wsRef, {
      lastSyncRevision: nextRevision,
      lastChunkCount: prepared.length,
      totalCipherBytes,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, wsPath);
  }

  return fetchCloudWorkspaceSummary(workspaceId);
}

interface StoredCloudChunkDoc extends EncryptedEnvelope {
  chunkId: string;
  chunkType: CloudChunkType;
  scopeKey: string;
  shardIndex: number;
  totalShards: number;
}

export async function pullEncryptedCloudBundle(
  rawWorkspaceId: string,
  passphrase: string,
): Promise<{ bundle: CloudSyncBundle; summary: CloudWorkspaceSummary }> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Vui lòng đăng nhập tài khoản Google đã xác minh trước khi tải từ đám mây.');
  }
  if (passphrase.length < 8) {
    throw new Error('Vui lòng nhập mật khẩu giải mã đám mây (tối thiểu 8 ký tự).');
  }
  const workspaceId = sanitizeWorkspaceId(rawWorkspaceId);
  const summary = await fetchCloudWorkspaceSummary(workspaceId);
  if (!summary.exists) {
    throw new Error(`Chưa có bản đồng bộ đám mây nào cho Workspace "${workspaceId}".`);
  }

  const chunksPath = `workspaces/${workspaceId}/chunks`;
  const docs: StoredCloudChunkDoc[] = [];
  try {
    const snap = await getDocs(
      query(collection(db, 'workspaces', workspaceId, 'chunks'), limit(MAX_CHUNKS_QUERY)),
    );
    for (const d of snap.docs) {
      docs.push(d.data() as StoredCloudChunkDoc);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, chunksPath);
  }

  if (docs.length === 0) {
    throw new Error('Workspace trên đám mây chưa có dữ liệu mã hóa nào.');
  }

  const grouped = new Map<string, StoredCloudChunkDoc[]>();
  for (const item of docs) {
    const groupKey = `${item.chunkType}:${item.scopeKey}`;
    const arr = grouped.get(groupKey) || [];
    arr.push(item);
    grouped.set(groupKey, arr);
  }

  async function reassemble<T>(chunkType: CloudChunkType, scopeKey: string): Promise<T | null> {
    const items = grouped.get(`${chunkType}:${scopeKey}`);
    if (!items || items.length === 0) return null;
    items.sort((a, b) => a.shardIndex - b.shardIndex);
    const decryptedParts: string[] = [];
    for (const part of items) {
      decryptedParts.push(await decryptEnvelopeToUtf8(part, passphrase));
    }
    return JSON.parse(decryptedParts.join('')) as T;
  }

  const roles = (await reassemble<unknown[]>('roles', 'all')) || [];
  const drawingMeta =
    (await reassemble<Omit<CloudSyncBundle['drawingSync'], 'rows'>>('drawing_meta', 'meta')) || {
      disciplines: [],
      suggestions: [],
      generatedAt: new Date().toISOString(),
    };

  const rows: Array<{ discipline: string } & Record<string, unknown>> = [];
  for (const [key, items] of grouped.entries()) {
    if (!key.startsWith('drawing_rows:')) continue;
    items.sort((a, b) => a.shardIndex - b.shardIndex);
    const parts: string[] = [];
    for (const part of items) {
      parts.push(await decryptEnvelopeToUtf8(part, passphrase));
    }
    const parsed = JSON.parse(parts.join('')) as Array<{ discipline: string } & Record<string, unknown>>;
    if (Array.isArray(parsed)) rows.push(...parsed);
  }

  const vaultCatalog = (await reassemble<unknown[]>('vault_catalog', 'index')) || [];
  const auditSummary = (await reassemble<CloudSyncBundle['auditSummary']>('audit_meta', 'summary')) || {
    activeCount: 0,
    archivedFiles: 0,
    intact: true,
    tipHash: '',
  };

  return {
    bundle: {
      format: 'ei-cloud-sync-v1',
      exportedAt: summary.updatedAtIso || new Date().toISOString(),
      roles,
      drawingSync: { ...drawingMeta, rows },
      vaultCatalog,
      auditSummary,
    },
    summary,
  };
}
