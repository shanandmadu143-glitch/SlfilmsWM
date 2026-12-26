import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';

interface PeerClient {
  ws: WebSocket;
  uid: string;
  phoneNumber: string;
  displayName: string;
  activePeerPhone: string | null;
}

const VALID_PHONE_RX = /^07\d{8}$/;

export function attachCallSignalingServer(httpServer: HttpServer): void {
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws/call',
    maxPayload: 256 * 1024,
  });

  const peersByPhone = new Map<string, PeerClient>();
  const clientsBySocket = new WeakMap<WebSocket, PeerClient>();

  const sendSafe = (ws: WebSocket | undefined, payload: Record<string, unknown>) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify(payload));
  };

  const cleanupClient = (ws: WebSocket) => {
    const client = clientsBySocket.get(ws);
    if (!client) return;

    if (client.activePeerPhone) {
      const peer = peersByPhone.get(client.activePeerPhone);
      if (peer && peer.activePeerPhone === client.phoneNumber) {
        peer.activePeerPhone = null;
        sendSafe(peer.ws, {
          type: 'call-hangup',
          fromPhone: client.phoneNumber,
          reason: 'disconnected',
        });
      }
      client.activePeerPhone = null;
    }

    const mapped = peersByPhone.get(client.phoneNumber);
    if (mapped && mapped.ws === ws) {
      peersByPhone.delete(client.phoneNumber);
    }
    clientsBySocket.delete(ws);
  };

  const heartbeat = setInterval(() => {
    for (const client of peersByPhone.values()) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.ping();
      }
    }
  }, 25_000);

  wss.on('close', () => clearInterval(heartbeat));

  wss.on('connection', (ws) => {
    ws.on('close', () => cleanupClient(ws));
    ws.on('error', () => cleanupClient(ws));

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'register') {
        const uid = typeof msg.uid === 'string' ? msg.uid.trim().slice(0, 128) : '';
        const phoneNumber = typeof msg.phoneNumber === 'string' ? msg.phoneNumber.trim() : '';
        const displayName =
          typeof msg.displayName === 'string' && msg.displayName.trim()
            ? msg.displayName.trim().slice(0, 120)
            : 'Wasana User';

        if (!uid || !VALID_PHONE_RX.test(phoneNumber)) {
          sendSafe(ws, { type: 'call-error', code: 'INVALID_IDENTITY', message: 'Invalid Web Call registration.' });
          return;
        }

        const previous = peersByPhone.get(phoneNumber);
        if (previous && previous.ws !== ws) {
          sendSafe(previous.ws, { type: 'replaced' });
          cleanupClient(previous.ws);
        }

        const peer: PeerClient = {
          ws,
          uid,
          phoneNumber,
          displayName,
          activePeerPhone: null,
        };
        peersByPhone.set(phoneNumber, peer);
        clientsBySocket.set(ws, peer);
        sendSafe(ws, { type: 'registered', phoneNumber });
        return;
      }

      const sender = clientsBySocket.get(ws);
      if (!sender) {
        sendSafe(ws, { type: 'call-error', code: 'NOT_REGISTERED', message: 'Sign in with Google first.' });
        return;
      }

      const targetPhone = typeof msg.toPhone === 'string' ? msg.toPhone.trim() : '';
      if (!VALID_PHONE_RX.test(targetPhone)) {
        sendSafe(ws, { type: 'call-error', code: 'INVALID_NUMBER', message: 'Enter a valid 10-digit 07XXXXXXXX number.' });
        return;
      }

      if (targetPhone === sender.phoneNumber) {
        sendSafe(ws, { type: 'call-error', code: 'SELF_CALL', message: 'You cannot call your own number.' });
        return;
      }

      const target = peersByPhone.get(targetPhone);

      if (type === 'call-offer') {
        if (!target || target.ws.readyState !== WebSocket.OPEN) {
          sendSafe(ws, {
            type: 'call-unavailable',
            toPhone: targetPhone,
            message: 'Recipient is currently offline. Make sure they are signed in and have Wasana open.',
          });
          return;
        }
        if (target.activePeerPhone && target.activePeerPhone !== sender.phoneNumber) {
          sendSafe(ws, {
            type: 'call-busy',
            toPhone: targetPhone,
            message: 'Line is currently busy on another call.',
          });
          return;
        }

        sender.activePeerPhone = targetPhone;
        target.activePeerPhone = sender.phoneNumber;

        sendSafe(target.ws, {
          type: 'incoming-call',
          fromPhone: sender.phoneNumber,
          fromName: sender.displayName,
          offer: msg.offer,
        });
        sendSafe(ws, {
          type: 'call-ringing',
          toPhone: targetPhone,
          toName: target.displayName,
        });
        return;
      }

      if (!target || target.ws.readyState !== WebSocket.OPEN) {
        if (type === 'call-hangup') {
          sender.activePeerPhone = null;
        }
        return;
      }

      if (type === 'call-answer') {
        sender.activePeerPhone = targetPhone;
        target.activePeerPhone = sender.phoneNumber;
        sendSafe(target.ws, {
          type: 'call-answer',
          fromPhone: sender.phoneNumber,
          fromName: sender.displayName,
          answer: msg.answer,
        });
        return;
      }

      if (type === 'call-ice') {
        sendSafe(target.ws, {
          type: 'call-ice',
          fromPhone: sender.phoneNumber,
          candidate: msg.candidate,
        });
        return;
      }

      if (type === 'call-decline' || type === 'call-hangup') {
        sender.activePeerPhone = null;
        if (target.activePeerPhone === sender.phoneNumber) {
          target.activePeerPhone = null;
        }
        sendSafe(target.ws, {
          type: type,
          fromPhone: sender.phoneNumber,
        });
      }
    });
  });
}
