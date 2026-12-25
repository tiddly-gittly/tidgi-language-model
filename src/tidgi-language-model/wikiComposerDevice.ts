import type { AttachmentReference } from 'memeloop';
import {
  type AgentDeviceRpcClient,
  ATTACHMENT_UPLOAD_LIMITS,
  buildAttachmentUploadChunkRequest,
  createAgentDeviceRpcClient,
  createAgentDeviceRpcRequestId as createId,
} from 'memeloop/device-network';
import type { WikiAgentDesktopHost } from './hostEnvironment';

type Network = NonNullable<WikiAgentDesktopHost['deviceNetwork']>;

// AbortSignal cannot cross Electron IPC. Scope cancellable transport work to a
// Desktop operation; never discard an admission reply (it contains the run ID).
async function operation<T>(network: Network, signal: AbortSignal, call: (operationId: string) => Promise<T>) {
  signal.throwIfAborted();
  const operationId = createId();
  const abort = () => {
    void network.abortOperation(operationId).catch(() => undefined);
  };
  signal.addEventListener('abort', abort, { once: true });
  try {
    const result = await call(operationId);
    signal.throwIfAborted();
    return result;
  } finally {
    signal.removeEventListener('abort', abort);
    await network.finishOperation(operationId).catch(() => undefined);
  }
}

export function deviceClient(network: Network, peerId: string): AgentDeviceRpcClient {
  return createAgentDeviceRpcClient({
    peerId,
    sendRpc: (peer, method, data, options) => options?.signal
      ? operation(network, options.signal, operationId => network.sendRpc(peer, method, data, { operationId }))
      : network.sendRpc(peer, method, data),
  });
}

export async function executionDevice(host: WikiAgentDesktopHost, conversationId: string, peerId?: string) {
  if (!peerId) return;
  const network = host.deviceNetwork;
  if (!network) throw new Error('wiki_agent_device_network_unavailable');
  if ((await network.getLocalIdentity()).peerId === peerId) return;
  const devices = await network.listDevices();
  if (!devices.some(device => device.peerId === peerId && device.trusted && device.capabilities.agentLoop)) {
    throw new Error('wiki_agent_execution_target_unavailable');
  }
  return {
    peerId,
    client: deviceClient(network, peerId),
    async sync(signal: AbortSignal) {
      const result = await operation(network, signal, operationId => network.syncWithDevice(peerId, { conversationIds: [conversationId], operationId }));
      if (!result.complete) throw new Error('wiki_agent_conversation_sync_failed');
    },
  };
}

export async function uploadToDevice(
  instance: NonNullable<WikiAgentDesktopHost['agentInstance']>,
  client: AgentDeviceRpcClient,
  conversationId: string,
  reference: AttachmentReference,
  signal: AbortSignal,
) {
  const { uploadId, maxChunkBytes } = await client.beginAttachmentUpload({
    conversationId, filename: reference.filename, mimeType: reference.mimeType, requestId: createId(), totalBytes: reference.size,
  }, { signal });
  const limit = Math.min(maxChunkBytes, ATTACHMENT_UPLOAD_LIMITS.chunkBytes, 256 * 1024);
  for (let offset = 0; offset < reference.size;) {
    signal.throwIfAborted();
    const maxBytes = Math.min(limit, reference.size - offset);
    const data = await instance.readAgentAttachmentChunk({ conversationId, reference, offset, maxBytes });
    signal.throwIfAborted();
    if (!data?.byteLength || data.byteLength > maxBytes) throw new Error('attachment_read_incomplete');
    const chunk = await buildAttachmentUploadChunkRequest({ conversationId, uploadId, data, offset, requestId: createId() });
    const result = await client.uploadAttachmentChunk(chunk, { signal });
    if (result.offset !== offset || result.byteLength !== data.byteLength) throw new Error('attachment_upload_diverged');
    offset += data.byteLength;
  }
  const { attachment } = await client.commitAttachmentUpload({
    conversationId, uploadId, requestId: createId(), sha256: reference.contentHash, size: reference.size,
  }, { signal });
  if (attachment.contentHash !== reference.contentHash || attachment.size !== reference.size ||
    attachment.filename !== reference.filename || attachment.mimeType !== reference.mimeType) throw new Error('attachment_commit_diverged');
}
