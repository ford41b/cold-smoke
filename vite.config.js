import { defineConfig } from 'vite';
export default defineConfig({ base: './', build: { target: 'es2022', chunkSizeWarningLimit: 3000 }, server: { hmr: false }, optimizeDeps: { include: ['three/webgpu', 'three/tsl', 'three/addons/tsl/display/BloomNode.js'] } });
