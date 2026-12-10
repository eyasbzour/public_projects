import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import pkg from './package.json' with { type: 'json' }

// package.json is the one source for the version (Gradle reads it too) and for the
// GitHub repo the in-app update check reads releases from ("github:owner/name").
export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __UPDATE_REPO__: JSON.stringify(pkg.repository.replace(/^github:/, '')),
  },
})
