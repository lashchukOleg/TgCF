import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  test: {
    // Тесты дат проверяют поведение для UTC+3: именно там ловилась ошибка «вчера после полуночи».
    env: { TZ: 'Europe/Moscow' },
  },
});
