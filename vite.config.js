import { defineConfig } from 'vite';
import { attachRooms } from './server/rooms.mjs';

// Online play also works in `npm run dev` and `npm run preview`.
const rooms = { name: 'online-rooms', configureServer: (s) => { if (s.httpServer) attachRooms(s.httpServer); }, configurePreviewServer: (s) => { attachRooms(s.httpServer); } };
export default defineConfig({ plugins: [rooms], build: { chunkSizeWarningLimit: 6000 } });
