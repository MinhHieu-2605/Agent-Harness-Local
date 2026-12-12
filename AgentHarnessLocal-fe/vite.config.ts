import { defineConfig } from 'vite';

// Đường dẫn tương đối để bản build chạy được từ file:// trong app desktop.
export default defineConfig({ base: './' });
