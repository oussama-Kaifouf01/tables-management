import { io, Socket } from 'socket.io-client'

let socket: Socket | null = null

export function getSocket(): Socket {
  if (!socket) {
    const base = (import.meta.env.VITE_API_URL as string)?.replace(/\/api$/, '') || 'http://localhost:1337'
    socket = io(base, { autoConnect: true })
  }
  return socket
}
