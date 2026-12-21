import type { DirectorySelection } from '../../config/folder.config';

const transient = new Set([
  'Project drive unavailable. Connect or mount the drive and try again.',
  'Project folder not found. Check its location and try again.',
]);

// Chờ ổ đĩa khởi động. Không thử lại nếu người dùng đã chuyển dự án.
export async function reopenWhenReady(
  open: () => Promise<DirectorySelection>,
  current: () => boolean,
  wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)),
) {
  const delays = [1000, 3000];
  for (let attempt = 0; current(); attempt++) {
    try {
      const selection = await open();
      return current() ? selection : undefined;
    } catch (cause) {
      if (!current()) return;
      const message = cause instanceof Error ? cause.message : String(cause);
      if (!transient.has(message) || attempt >= delays.length) throw cause;
      await wait(delays[attempt]);
    }
  }
}
