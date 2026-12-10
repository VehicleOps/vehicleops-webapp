import { useEffect, useRef } from 'react';

interface EventSource2 {
  subscribe: (path: string, handlers: { onEvent: (event: { type: string }) => void }) => () => void;
}

/**
 * Nghe luồng sự kiện đẩy (Mục 11.7) và gọi `onChange` khi có thay đổi hoặc khi luồng đứt và đang hỏi lại định kỳ.
 * Các sự kiện dồn dập được gộp trong 400 ms. `onChange` thường làm mới các truy vấn đang hiển thị.
 */
export function useServerEvents(client: EventSource2, onChange: () => void, enabled = true): void {
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });
  useEffect(() => {
    if (!enabled) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = client.subscribe('/events/stream', {
      onEvent: () => {
        clearTimeout(timer);
        timer = setTimeout(() => latest.current(), 400);
      },
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [client, enabled]);
}
