import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import axios from 'axios'
import {
  Video, Plus, LogIn, LogOut, Copy, Check,
  Users, Shield, Clock, Sparkles
} from 'lucide-react'

export default function Dashboard() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [joinId, setJoinId] = useState('')
  const [creating, setCreating] = useState(false)
  const [copied, setCopied] = useState(false)
  const [newRoom, setNewRoom] = useState('')

  const createRoom = async () => {
    setCreating(true)
    try {
      const res = await axios.post('/api/auth/create-room')
      setNewRoom(res.data.roomId)
    } finally {
      setCreating(false)
    }
  }

  const copyRoom = () => {
    navigator.clipboard.writeText(newRoom)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const startMeeting = () => {
    if (newRoom) navigate(`/meeting/${newRoom}`)
  }

  const joinMeeting = e => {
    e.preventDefault()
    if (joinId.trim()) navigate(`/meeting/${joinId.trim()}`)
  }

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  const initials = user?.username?.slice(0, 2).toUpperCase() || 'U'

  return (
    <div className="min-h-screen bg-gray-950">
      {/* Nav */}
      <nav className="border-b border-gray-800/60 bg-gray-900/80 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-brand-600 rounded-lg flex items-center justify-center">
              <Video className="w-4 h-4 text-white" />
            </div>
            <span className="text-lg font-bold">MeetX</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-2 text-sm text-gray-400">
              <div className="w-7 h-7 bg-brand-700 rounded-full flex items-center justify-center text-xs font-bold text-white">
                {initials}
              </div>
              <span>{user?.username}</span>
              {user?.role === 'admin' && (
                <span className="bg-brand-900/50 text-brand-400 text-xs px-2 py-0.5 rounded-full border border-brand-800 flex items-center gap-1">
                  <Shield className="w-3 h-3" /> Admin
                </span>
              )}
            </div>
            <button onClick={handleLogout} className="flex items-center gap-1.5 text-sm text-gray-400 hover:text-white transition-colors px-3 py-1.5 rounded-lg hover:bg-gray-800">
              <LogOut className="w-4 h-4" /> Sign out
            </button>
          </div>
        </div>
      </nav>

      <div className="max-w-6xl mx-auto px-4 py-10">
        {/* Hero greeting */}
        <div className="mb-10">
          <h1 className="text-3xl font-bold mb-1">
            Good to see you, <span className="text-brand-400">{user?.username}</span> 👋
          </h1>
          <p className="text-gray-400">Ready to connect? Create or join a meeting below.</p>
        </div>

        {/* Main cards */}
        <div className="grid md:grid-cols-2 gap-5 mb-8">
          {/* Create meeting */}
          <div className="glass-card p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 bg-brand-600/20 rounded-xl flex items-center justify-center">
                <Plus className="w-5 h-5 text-brand-400" />
              </div>
              <div>
                <h2 className="font-semibold">New Meeting</h2>
                <p className="text-gray-400 text-sm">Start an instant meeting</p>
              </div>
            </div>

            {!newRoom ? (
              <button onClick={createRoom} disabled={creating} className="btn-primary w-full flex items-center justify-center gap-2">
                {creating
                  ? <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Creating…</>
                  : <><Sparkles className="w-4 h-4" /> Create Meeting</>
                }
              </button>
            ) : (
              <div className="space-y-3">
                <div className="bg-gray-800/60 rounded-xl p-3 flex items-center gap-2">
                  <span className="text-brand-400 font-mono font-semibold text-sm flex-1 truncate">Room: {newRoom}</span>
                  <button onClick={copyRoom} className="text-gray-400 hover:text-white transition-colors">
                    {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-xs text-gray-500">Share this ID with others to invite them</p>
                <div className="flex gap-2">
                  <button onClick={startMeeting} className="btn-primary flex-1 flex items-center justify-center gap-2">
                    <Video className="w-4 h-4" /> Start Meeting
                  </button>
                  <button onClick={() => setNewRoom('')} className="btn-secondary px-3">
                    Reset
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Join meeting */}
          <div className="glass-card p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 bg-green-600/20 rounded-xl flex items-center justify-center">
                <LogIn className="w-5 h-5 text-green-400" />
              </div>
              <div>
                <h2 className="font-semibold">Join Meeting</h2>
                <p className="text-gray-400 text-sm">Enter a room ID to join</p>
              </div>
            </div>
            <form onSubmit={joinMeeting} className="space-y-3">
              <input
                className="input-field"
                placeholder="Enter Room ID (e.g. AB12CD34)"
                value={joinId}
                onChange={e => setJoinId(e.target.value.toUpperCase())}
              />
              <button type="submit" disabled={!joinId.trim()} className="btn-primary w-full flex items-center justify-center gap-2 disabled:opacity-40">
                <LogIn className="w-4 h-4" /> Join Meeting
              </button>
            </form>
          </div>
        </div>

        {/* Feature highlights */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[
            { icon: <Video className="w-5 h-5 text-brand-400" />, title: 'HD Video', desc: 'Crystal clear video powered by WebRTC' },
            { icon: <Users className="w-5 h-5 text-green-400" />, title: 'Multi-participant', desc: 'Host meetings with unlimited participants' },
            { icon: <Clock className="w-5 h-5 text-yellow-400" />, title: 'No time limit', desc: 'Meet as long as you need, for free' },
          ].map(f => (
            <div key={f.title} className="glass-card p-4 flex gap-3 items-start">
              <div className="mt-0.5">{f.icon}</div>
              <div>
                <div className="font-medium text-sm">{f.title}</div>
                <div className="text-gray-400 text-xs mt-0.5">{f.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
