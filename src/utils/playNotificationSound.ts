export function playNotificationSound() {
  const audio = new Audio('/Campainha.mp3');
  audio.preload = 'auto';
  audio.volume = 1;

  void audio.play().catch(() => {
    // O navegador pode bloquear áudio automático antes da primeira interação.
  });
}
