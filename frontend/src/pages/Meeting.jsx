import { useEffect, useRef, useState, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { io } from 'socket.io-client'
import {
  Mic, MicOff, Video, VideoOff, PhoneOff,
  MessageSquare, Users, Copy, Check, Send, X,
  ScreenShare, ScreenShareOff
} from 'lucide-react'

// ── WebRTC ICE config with STUN servers (works across different networks) ──
const ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    // Free TURN server from Open Relay Project (for strict NAT environments)
    {
      urls: 'turn:openrelay.metered.ca:80',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: 'turn:openrelay.metered.ca:443',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
  ],
}

// ── Video tile component ────────────────────────────────────────────────────
function VideoTile({ stream, username, muted = false, isLocal = false, videoOn = true, audioOn = true }) {
  const videoRef = useRef(null)

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream
    }
  }, [stream])

  const initials = username?.slice(0, 2).toUpperCase() || '??'

  return (
    <div className="relative bg-gray-900 rounded-2xl overflow-hidden aspect-video flex items-center justify-center group">
      {videoOn && stream ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={muted}
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="flex flex-col items-center gap-2">
          <div className="w-16 h-16 rounded-full bg-brand-700 flex items-center justify-center text-2xl font-bold">
            {initials}
          </div>
          <span className="text-gray-300 text-sm">{username}</span>
        </div>
      )}

      {/* Bottom bar */}
      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 to-transparent px-3 py-2 flex items-center justify-between opacity-0 group-hover:opacity-100 transition-opacity">
        <span className="text-white text-xs font-medium truncate">
          {username}{isLocal ? ' (You)' : ''}
        </span>
        <div className="flex items-center gap-1">
          {!audioOn && <MicOff className="w-3.5 h-3.5 text-red-400" />}
          {!videoOn && <VideoOff className="w-3.5 h-3.5 text-red-400" />}
        </div>
      </div>

      {/* Always-visible name badge */}
      <div className="absolute bottom-2 left-2 bg-black/50 text-white text-xs px-2 py-0.5 rounded-md group-hover:opacity-0 transition-opacity">
        {username}{isLocal ? ' (You)' : ''}
      </div>
    </div>
  )
}

// ── Main Meeting Component ─────────────────────────────────────────────────
export default function Meeting() {
  const { roomId } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()

  // Refs
  const socketRef = useRef(null)
  const localStreamRef = useRef(null)
  const peerConnections = useRef({}) // socketId → RTCPeerConnection

  // State
  const [localStream, setLocalStream] = useState(null)
  const [remoteStreams, setRemoteStreams] = useState({}) // socketId → { stream, username, video, audio }
  const [participants, setParticipants] = useState([])
  const [audioOn, setAudioOn] = useState(true)
  const [videoOn, setVideoOn] = useState(true)
  const [screenSharing, setScreenSharing] = useState(false)
  const [showChat, setShowChat] = useState(false)
  const [showParticipants, setShowParticipants] = useState(false)
  const [messages, setMessages] = useState([])
  const [msgInput, setMsgInput] = useState('')
  const [copied, setCopied] = useState(false)
  const [connected, setConnected] = useState(false)
  const chatEndRef = useRef(null)

  // ── Create peer connection for a remote peer ──────────────────────────────
  const createPeerConnection = useCallback((remoteSocketId, remoteUsername) => {
    if (peerConnections.current[remoteSocketId]) return peerConnections.current[remoteSocketId]

    const pc = new RTCPeerConnection(ICE_CONFIG)

    // Add local tracks to this connection
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => {
        pc.addTrack(track, localStreamRef.current)
      })
    }

    // When we receive remote tracks
    pc.ontrack = ({ streams }) => {
      const remoteStream = streams[0]
      setRemoteStreams(prev => ({
        ...prev,
        [remoteSocketId]: { stream: remoteStream, username: remoteUsername, video: true, audio: true }
      }))
    }

    // Forward ICE candidates to signaling server
    pc.onicecandidate = ({ candidate }) => {
      if (candidate && socketRef.current) {
        socketRef.current.emit('ice-candidate', { to: remoteSocketId, candidate })
      }
    }

    pc.onconnectionstatechange = () => {
      console.log(`Connection to ${remoteSocketId}: ${pc.connectionState}`)
      if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
        setRemoteStreams(prev => {
          const next = { ...prev }
          delete next[remoteSocketId]
          return next
        })
        delete peerConnections.current[remoteSocketId]
      }
    }

    peerConnections.current[remoteSocketId] = pc
    return pc
  }, [])

  // ── Setup local media & socket ────────────────────────────────────────────
  useEffect(() => {
    let mounted = true

    const init = async () => {
      // Get user media
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
        if (!mounted) return
        localStreamRef.current = stream
        setLocalStream(stream)
      } catch (err) {
        console.error('Media error:', err)
        // Try audio-only
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true })
          if (!mounted) return
          localStreamRef.current = stream
          setLocalStream(stream)
          setVideoOn(false)
        } catch (e) {
          console.error('No media available')
        }
      }

      // Connect socket
      const socket = io('/', { withCredentials: true })
      socketRef.current = socket

      socket.on('connect', () => {
        setConnected(true)
        socket.emit('join-room', { roomId, username: user?.username })
      })

      // ── Existing participants when joining ──────────────────────────────
      socket.on('existing-participants', async (existingPeers) => {
        for (const peer of existingPeers) {
          const pc = createPeerConnection(peer.socketId, peer.username)
          const offer = await pc.createOffer()
          await pc.setLocalDescription(offer)
          socket.emit('offer', { to: peer.socketId, offer })
        }
      })

      // ── New user joined — they will send us an offer ────────────────────
      socket.on('user-joined', ({ socketId, username }) => {
        // Just pre-create the connection; wait for their offer
        console.log('User joined:', username)
      })

      // ── Receive offer ───────────────────────────────────────────────────
      socket.on('offer', async ({ from, username, offer }) => {
        const pc = createPeerConnection(from, username)
        await pc.setRemoteDescription(new RTCSessionDescription(offer))
        const answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)
        socket.emit('answer', { to: from, answer })
      })

      // ── Receive answer ──────────────────────────────────────────────────
      socket.on('answer', async ({ from, answer }) => {
        const pc = peerConnections.current[from]
        if (pc) {
          await pc.setRemoteDescription(new RTCSessionDescription(answer))
        }
      })

      // ── Receive ICE candidate ────────────────────────────────────────────
      socket.on('ice-candidate', async ({ from, candidate }) => {
        const pc = peerConnections.current[from]
        if (pc && candidate) {
          try { await pc.addIceCandidate(new RTCIceCandidate(candidate)) } catch (e) {}
        }
      })

      // ── User left ────────────────────────────────────────────────────────
      socket.on('user-left', ({ socketId }) => {
        if (peerConnections.current[socketId]) {
          peerConnections.current[socketId].close()
          delete peerConnections.current[socketId]
        }
        setRemoteStreams(prev => {
          const next = { ...prev }
          delete next[socketId]
          return next
        })
      })

      // ── Participants list ─────────────────────────────────────────────────
      socket.on('participants-updated', (list) => {
        setParticipants(list)
      })

      // ── Media state changes ───────────────────────────────────────────────
      socket.on('media-state-changed', ({ socketId, video, audio }) => {
        setRemoteStreams(prev => {
          if (!prev[socketId]) return prev
          return { ...prev, [socketId]: { ...prev[socketId], video, audio } }
        })
      })

      // ── Chat ──────────────────────────────────────────────────────────────
      socket.on('chat-message', (msg) => {
        setMessages(prev => [...prev, msg])
      })

      socket.on('disconnect', () => setConnected(false))
    }

    init()

    return () => {
      mounted = false
      // Cleanup
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach(t => t.stop())
      }
      Object.values(peerConnections.current).forEach(pc => pc.close())
      socketRef.current?.disconnect()
    }
  }, [roomId, user, createPeerConnection])

  // Auto scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // ── Controls ──────────────────────────────────────────────────────────────
  const toggleAudio = () => {
    if (!localStreamRef.current) return
    const track = localStreamRef.current.getAudioTracks()[0]
    if (track) {
      track.enabled = !track.enabled
      setAudioOn(track.enabled)
      socketRef.current?.emit('media-state', { roomId, video: videoOn, audio: track.enabled })
    }
  }

  const toggleVideo = () => {
    if (!localStreamRef.current) return
    const track = localStreamRef.current.getVideoTracks()[0]
    if (track) {
      track.enabled = !track.enabled
      setVideoOn(track.enabled)
      socketRef.current?.emit('media-state', { roomId, video: track.enabled, audio: audioOn })
    }
  }

  const toggleScreenShare = async () => {
    if (!screenSharing) {
      try {
        const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true })
        const screenTrack = screenStream.getVideoTracks()[0]

        // Replace video track in all peer connections
        Object.values(peerConnections.current).forEach(pc => {
          const sender = pc.getSenders().find(s => s.track?.kind === 'video')
          if (sender) sender.replaceTrack(screenTrack)
        })

        screenTrack.onended = () => {
          stopScreenShare()
        }

        localStreamRef.current.getVideoTracks().forEach(t => t.stop())
        localStreamRef.current.removeTrack(localStreamRef.current.getVideoTracks()[0])
        localStreamRef.current.addTrack(screenTrack)
        setLocalStream(new MediaStream(localStreamRef.current.getTracks()))
        setScreenSharing(true)
      } catch (e) {
        console.error('Screen share error', e)
      }
    } else {
      stopScreenShare()
    }
  }

  const stopScreenShare = async () => {
    try {
      const camStream = await navigator.mediaDevices.getUserMedia({ video: true })
      const camTrack = camStream.getVideoTracks()[0]

      Object.values(peerConnections.current).forEach(pc => {
        const sender = pc.getSenders().find(s => s.track?.kind === 'video')
        if (sender) sender.replaceTrack(camTrack)
      })

      localStreamRef.current.getVideoTracks().forEach(t => t.stop())
      localStreamRef.current.removeTrack(localStreamRef.current.getVideoTracks()[0])
      localStreamRef.current.addTrack(camTrack)
      setLocalStream(new MediaStream(localStreamRef.current.getTracks()))
      setScreenSharing(false)
    } catch (e) {
      setScreenSharing(false)
    }
  }

  const leaveMeeting = () => {
    if (localStreamRef.current) localStreamRef.current.getTracks().forEach(t => t.stop())
    Object.values(peerConnections.current).forEach(pc => pc.close())
    socketRef.current?.disconnect()
    navigate('/dashboard')
  }

  const sendMessage = e => {
    e.preventDefault()
    if (!msgInput.trim()) return
    const msg = { from: 'me', username: user?.username, message: msgInput, timestamp: new Date().toISOString() }
    setMessages(prev => [...prev, msg])
    socketRef.current?.emit('chat-message', { roomId, message: msgInput })
    setMsgInput('')
  }

  const copyRoomId = () => {
    navigator.clipboard.writeText(roomId)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  // ── Layout: compute grid columns based on participant count ───────────────
  const allVideos = [
    { id: 'local', stream: localStream, username: user?.username, muted: true, isLocal: true, videoOn, audioOn },
    ...Object.entries(remoteStreams).map(([id, info]) => ({
      id, stream: info.stream, username: info.username, muted: false, isLocal: false,
      videoOn: info.video, audioOn: info.audio
    }))
  ]
  const count = allVideos.length
  const gridCols = count <= 1 ? 'grid-cols-1' : count <= 2 ? 'grid-cols-2' : count <= 4 ? 'grid-cols-2' : 'grid-cols-3'

  const unreadCount = 0 // could track unread

  return (
    <div className="min-h-screen bg-gray-950 flex flex-col">
      {/* Header */}
      <div className="h-14 bg-gray-900/80 backdrop-blur border-b border-gray-800 flex items-center justify-between px-4 flex-shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 bg-brand-600 rounded-lg flex items-center justify-center">
              <Video className="w-3.5 h-3.5 text-white" />
            </div>
            <span className="font-bold text-sm">MeetX</span>
          </div>
          <div className="h-4 w-px bg-gray-700" />
          <button
            onClick={copyRoomId}
            className="flex items-center gap-1.5 bg-gray-800 hover:bg-gray-700 text-gray-300 text-xs px-2.5 py-1 rounded-lg transition-colors"
          >
            <span className="font-mono">{roomId}</span>
            {copied ? <Check className="w-3 h-3 text-green-400" /> : <Copy className="w-3 h-3" />}
          </button>
        </div>

        <div className="flex items-center gap-2">
          {!connected && <span className="text-yellow-400 text-xs flex items-center gap-1"><div className="w-1.5 h-1.5 bg-yellow-400 rounded-full animate-pulse" />Connecting…</span>}
          {connected && <span className="text-green-400 text-xs flex items-center gap-1"><div className="w-1.5 h-1.5 bg-green-400 rounded-full" />Connected</span>}
        </div>

        <div className="flex items-center gap-2">
          <button onClick={() => { setShowParticipants(p => !p); setShowChat(false) }}
            className={`relative p-2 rounded-xl transition-colors ${showParticipants ? 'bg-brand-600' : 'bg-gray-800 hover:bg-gray-700'}`}>
            <Users className="w-4 h-4" />
            <span className="absolute -top-1 -right-1 bg-brand-500 text-white text-xs w-4 h-4 rounded-full flex items-center justify-center font-bold">
              {count}
            </span>
          </button>
          <button onClick={() => { setShowChat(c => !c); setShowParticipants(false) }}
            className={`p-2 rounded-xl transition-colors ${showChat ? 'bg-brand-600' : 'bg-gray-800 hover:bg-gray-700'}`}>
            <MessageSquare className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex flex-1 overflow-hidden">
        {/* Video area */}
        <div className="flex-1 p-4 overflow-auto">
          <div className={`grid ${gridCols} gap-3 h-full`}>
            {allVideos.map(v => (
              <VideoTile key={v.id} {...v} />
            ))}
          </div>
        </div>

        {/* Side panel */}
        {(showChat || showParticipants) && (
          <div className="w-80 border-l border-gray-800 bg-gray-900 flex flex-col flex-shrink-0">
            {/* Panel header */}
            <div className="h-12 flex items-center justify-between px-4 border-b border-gray-800">
              <span className="font-semibold text-sm">
                {showChat ? 'Chat' : `Participants (${count})`}
              </span>
              <button onClick={() => { setShowChat(false); setShowParticipants(false) }} className="text-gray-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            {showParticipants && (
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {participants.map(p => (
                  <div key={p.socketId} className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-gray-800/50">
                    <div className="w-7 h-7 bg-brand-700 rounded-full flex items-center justify-center text-xs font-bold">
                      {p.username?.slice(0, 2).toUpperCase()}
                    </div>
                    <span className="text-sm text-gray-200">{p.username}</span>
                  </div>
                ))}
                {participants.length === 0 && (
                  <p className="text-gray-500 text-sm text-center mt-8">No participant data yet</p>
                )}
              </div>
            )}

            {showChat && (
              <>
                <div className="flex-1 overflow-y-auto p-3 space-y-3">
                  {messages.map((m, i) => (
                    <div key={i} className={`flex flex-col ${m.from === 'me' ? 'items-end' : 'items-start'}`}>
                      <span className="text-xs text-gray-500 mb-1 px-1">{m.username}</span>
                      <div className={`max-w-[85%] px-3 py-2 rounded-2xl text-sm ${m.from === 'me' ? 'bg-brand-600 text-white rounded-br-sm' : 'bg-gray-800 text-gray-100 rounded-bl-sm'}`}>
                        {m.message}
                      </div>
                    </div>
                  ))}
                  {messages.length === 0 && (
                    <p className="text-gray-500 text-sm text-center mt-8">No messages yet. Say hi! 👋</p>
                  )}
                  <div ref={chatEndRef} />
                </div>
                <form onSubmit={sendMessage} className="p-3 border-t border-gray-800 flex gap-2">
                  <input
                    className="flex-1 bg-gray-800 border border-gray-700 text-white text-sm placeholder-gray-500 rounded-xl px-3 py-2 focus:outline-none focus:ring-1 focus:ring-brand-500"
                    placeholder="Type a message…"
                    value={msgInput}
                    onChange={e => setMsgInput(e.target.value)}
                  />
                  <button type="submit" disabled={!msgInput.trim()} className="p-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl disabled:opacity-40 transition-colors">
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </>
            )}
          </div>
        )}
      </div>

      {/* Controls bar */}
      <div className="h-20 bg-gray-900/90 backdrop-blur border-t border-gray-800 flex items-center justify-center gap-3 flex-shrink-0">
        {/* Audio */}
        <button
          onClick={toggleAudio}
          title={audioOn ? 'Mute' : 'Unmute'}
          className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all ${audioOn ? 'bg-gray-700 hover:bg-gray-600' : 'bg-red-600 hover:bg-red-700'}`}
        >
          {audioOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
        </button>

        {/* Video */}
        <button
          onClick={toggleVideo}
          title={videoOn ? 'Stop video' : 'Start video'}
          className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all ${videoOn ? 'bg-gray-700 hover:bg-gray-600' : 'bg-red-600 hover:bg-red-700'}`}
        >
          {videoOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
        </button>

        {/* Screen share */}
        <button
          onClick={toggleScreenShare}
          title={screenSharing ? 'Stop sharing' : 'Share screen'}
          className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all ${screenSharing ? 'bg-brand-600 hover:bg-brand-700' : 'bg-gray-700 hover:bg-gray-600'}`}
        >
          {screenSharing ? <ScreenShareOff className="w-5 h-5" /> : <ScreenShare className="w-5 h-5" />}
        </button>

        {/* Leave */}
        <div className="w-px h-8 bg-gray-700 mx-1" />
        <button
          onClick={leaveMeeting}
          title="Leave meeting"
          className="w-14 h-12 bg-red-600 hover:bg-red-700 rounded-2xl flex items-center justify-center transition-all"
        >
          <PhoneOff className="w-5 h-5" />
        </button>
      </div>
    </div>
  )
}
