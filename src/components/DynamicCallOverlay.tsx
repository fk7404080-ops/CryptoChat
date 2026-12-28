import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Video,
  VideoOff,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CallSignalEvent } from '../types';

export interface ActiveCallRequest {
  peerId: string;
  peerName: string;
  peerAvatarWebp?: string | null;
  mediaMode: 'audio' | 'video';
}

interface DynamicCallOverlayProps {
  outgoingCall: ActiveCallRequest | null;
  onClearOutgoing: () => void;
}

type CallStatus = 'idle' | 'ringing-out' | 'ringing-in' | 'connecting' | 'connected';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const DynamicCallOverlay: React.FC<DynamicCallOverlayProps> = ({
  outgoingCall,
  onClearOutgoing,
}) => {
  const { sendCallSignal, subscribeCallEvents, pushToast } = useApp();
  const [status, setStatus] = useState<CallStatus>('idle');
  const [callId, setCallId] = useState<string>('');
  const [peerId, setPeerId] = useState<string>('');
  const [peerName, setPeerName] = useState<string>('');
  const [peerAvatar, setPeerAvatar] = useState<string | null>(null);
  const [mediaMode, setMediaMode] = useState<'audio' | 'video'>('audio');
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const pendingOfferRef = useRef<CallSignalEvent | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);

  const statusRef = useRef<CallStatus>(status);
  statusRef.current = status;
  const callIdRef = useRef<string>(callId);
  callIdRef.current = callId;
  const peerIdRef = useRef<string>(peerId);
  peerIdRef.current = peerId;

  const cleanupMediaAndRtc = useCallback(() => {
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        // Ignore close error
      }
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((t) => t.stop());
      remoteStreamRef.current = null;
    }
    pendingOfferRef.current = null;
    pendingIceRef.current = [];
    setStatus('idle');
    setCallId('');
    setPeerId('');
    setPeerName('');
    setPeerAvatar(null);
    setMuted(false);
    setCameraOff(false);
    setElapsedSeconds(0);
    onClearOutgoing();
  }, [onClearOutgoing]);

  const attachStreamsToElements = useCallback(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
    }
    if (remoteAudioRef.current && remoteStreamRef.current) {
      remoteAudioRef.current.srcObject = remoteStreamRef.current;
    }
  }, []);

  useEffect(() => {
    attachStreamsToElements();
  }, [status, expanded, mediaMode, attachStreamsToElements]);

  useEffect(() => {
    if (status !== 'connected') return;
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [status]);

  const createPeerConnection = useCallback(
    async (targetPeerId: string, activeCallId: string, mode: 'audio' | 'video') => {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: mode === 'video',
      });
      localStreamRef.current = stream;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.ontrack = (event) => {
        event.streams[0]?.getTracks().forEach((track) => {
          remoteStream.addTrack(track);
        });
        attachStreamsToElements();
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendCallSignal(targetPeerId, {
            type: 'call:ice',
            callId: activeCallId,
            mediaMode: mode,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setStatus('connected');
        } else if (
          pc.connectionState === 'failed' ||
          pc.connectionState === 'closed'
        ) {
          cleanupMediaAndRtc();
        }
      };

      attachStreamsToElements();
      return pc;
    },
    [attachStreamsToElements, cleanupMediaAndRtc, sendCallSignal]
  );

  // Start outgoing call when parent triggers one
  useEffect(() => {
    if (!outgoingCall) return;
    if (statusRef.current !== 'idle') return;

    let cancelled = false;
    const newCallId = crypto.randomUUID();
    setCallId(newCallId);
    setPeerId(outgoingCall.peerId);
    setPeerName(outgoingCall.peerName);
    setPeerAvatar(outgoingCall.peerAvatarWebp || null);
    setMediaMode(outgoingCall.mediaMode);
    setExpanded(true);
    setStatus('ringing-out');

    (async () => {
      try {
        const pc = await createPeerConnection(
          outgoingCall.peerId,
          newCallId,
          outgoingCall.mediaMode
        );
        if (cancelled) return;
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendCallSignal(outgoingCall.peerId, {
          type: 'call:offer',
          callId: newCallId,
          mediaMode: outgoingCall.mediaMode,
          sdp: offer,
        });
      } catch (err) {
        pushToast({
          variant: 'error',
          title: 'Could not start call',
          description:
            err instanceof Error
              ? err.message
              : 'Microphone or camera permission is required.',
        });
        cleanupMediaAndRtc();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [outgoingCall, createPeerConnection, sendCallSignal, cleanupMediaAndRtc, pushToast]);

  // Listen for incoming WebSocket WebRTC signals
  useEffect(() => {
    const unsubscribe = subscribeCallEvents(async (ev) => {
      if (ev.type === 'call:offer') {
        if (statusRef.current !== 'idle') {
          sendCallSignal(ev.fromUserId, {
            type: 'call:reject',
            callId: ev.callId,
            mediaMode: ev.mediaMode,
            reason: 'User is busy on another call.',
          });
          return;
        }
        pendingOfferRef.current = ev;
        pendingIceRef.current = [];
        setCallId(ev.callId);
        setPeerId(ev.fromUserId);
        setPeerName(ev.fromUserName);
        setPeerAvatar(ev.fromAvatarWebp || null);
        setMediaMode(ev.mediaMode);
        setExpanded(true);
        setStatus('ringing-in');
        sendCallSignal(ev.fromUserId, {
          type: 'call:ringing',
          callId: ev.callId,
          mediaMode: ev.mediaMode,
        });
        return;
      }

      if (ev.callId !== callIdRef.current) return;

      if (ev.type === 'call:answer' && ev.sdp && pcRef.current) {
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(ev.sdp));
        for (const cand of pendingIceRef.current) {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        }
        pendingIceRef.current = [];
        setStatus('connected');
      } else if (ev.type === 'call:ice' && ev.candidate) {
        if (pcRef.current && pcRef.current.remoteDescription) {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(ev.candidate)).catch(() => {});
        } else {
          pendingIceRef.current.push(ev.candidate);
        }
      } else if (ev.type === 'call:reject' || ev.type === 'call:end') {
        if (ev.type === 'call:reject') {
          pushToast({
            variant: 'info',
            title: 'Call declined',
            description: ev.reason || `${ev.fromUserName} declined the call.`,
          });
        }
        cleanupMediaAndRtc();
      }
    });
    return unsubscribe;
  }, [subscribeCallEvents, sendCallSignal, cleanupMediaAndRtc, pushToast]);

  // Clean teardown if component unmounts during call
  useEffect(() => {
    return () => {
      if (pcRef.current) pcRef.current.close();
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const handleAcceptIncoming = async () => {
    const offerEvent = pendingOfferRef.current;
    if (!offerEvent || !offerEvent.sdp) return;
    setStatus('connecting');
    try {
      const pc = await createPeerConnection(
        offerEvent.fromUserId,
        offerEvent.callId,
        offerEvent.mediaMode
      );
      await pc.setRemoteDescription(new RTCSessionDescription(offerEvent.sdp));
      for (const cand of pendingIceRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
      }
      pendingIceRef.current = [];
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sendCallSignal(offerEvent.fromUserId, {
        type: 'call:answer',
        callId: offerEvent.callId,
        mediaMode: offerEvent.mediaMode,
        sdp: answer,
      });
      setStatus('connected');
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Call connection failed',
        description: err instanceof Error ? err.message : 'Unable to access microphone/camera.',
      });
      sendCallSignal(offerEvent.fromUserId, {
        type: 'call:reject',
        callId: offerEvent.callId,
        mediaMode: offerEvent.mediaMode,
      });
      cleanupMediaAndRtc();
    }
  };

  const handleDeclineOrEnd = () => {
    if (peerIdRef.current && callIdRef.current) {
      sendCallSignal(peerIdRef.current, {
        type: statusRef.current === 'ringing-in' ? 'call:reject' : 'call:end',
        callId: callIdRef.current,
        mediaMode,
      });
    }
    cleanupMediaAndRtc();
  };

  const toggleMute = () => {
    if (!localStreamRef.current) return;
    const nextMuted = !muted;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setMuted(nextMuted);
  };

  const toggleCamera = () => {
    if (!localStreamRef.current || mediaMode !== 'video') return;
    const nextOff = !cameraOff;
    localStreamRef.current.getVideoTracks().forEach((t) => {
      t.enabled = !nextOff;
    });
    setCameraOff(nextOff);
  };

  if (status === 'idle') return null;

  return (
    <div className="fixed top-4 right-4 left-4 z-50 mx-auto max-w-md sm:left-auto sm:w-96">
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />
      <div className="overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 text-slate-100 shadow-2xl transition-all duration-200">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            {peerAvatar ? (
              <img
                src={peerAvatar}
                alt={peerName}
                className="h-10 w-10 shrink-0 rounded-full object-cover"
              />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white">
                {peerName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{peerName}</p>
              <p className="text-xs text-slate-300 tabular-nums">
                {status === 'ringing-out'
                  ? `Calling (${mediaMode})...`
                  : status === 'ringing-in'
                  ? `Incoming ${mediaMode} call`
                  : status === 'connecting'
                  ? 'Connecting peer media...'
                  : `Connected · ${formatDuration(elapsedSeconds)}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? 'Minimize call overlay' : 'Expand call overlay'}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800"
          >
            {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>

        {expanded && mediaMode === 'video' && (status === 'connecting' || status === 'connected') && (
          <div className="relative mx-3 mb-3 aspect-video overflow-hidden rounded-xl bg-slate-950">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="h-full w-full object-cover"
            />
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className="absolute right-2 bottom-2 h-20 w-28 rounded-lg border border-slate-700 bg-slate-900 object-cover shadow-md"
            />
          </div>
        )}

        <div className="flex items-center justify-center gap-3 border-t border-slate-800 bg-slate-950/60 px-4 py-3">
          {status === 'ringing-in' ? (
            <>
              <button
                type="button"
                onClick={handleAcceptIncoming}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                <PhoneIncoming className="h-4 w-4" />
                Accept
              </button>
              <button
                type="button"
                onClick={handleDeclineOrEnd}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
              >
                <PhoneOff className="h-4 w-4" />
                Decline
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
                className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
                  muted ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              {mediaMode === 'video' && (
                <button
                  type="button"
                  onClick={toggleCamera}
                  aria-label={cameraOff ? 'Turn camera on' : 'Turn camera off'}
                  className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
                    cameraOff
                      ? 'bg-amber-600 text-white'
                      : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  {cameraOff ? <VideoOff className="h-4 w-4" /> : <Video className="h-4 w-4" />}
                </button>
              )}
              <button
                type="button"
                onClick={handleDeclineOrEnd}
                aria-label="End call"
                className="inline-flex h-11 items-center gap-2 rounded-full bg-red-600 px-5 text-sm font-semibold text-white hover:bg-red-700"
              >
                {mediaMode === 'video' ? <PhoneOff className="h-4 w-4" /> : <Phone className="h-4 w-4 rotate-135" />}
                <span>End</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
