import { Sparkles } from 'lucide-react';

/** Nhãn đánh dấu nội dung do AI đề xuất; mọi nội dung AI đi qua nhãn này (CLAUDE.md Mục 14.5). */
export function AiLabel({ text = 'Đề xuất của AI' }: { text?: string }) {
  return <span className="ai-label"><Sparkles size={14} aria-hidden="true" />{text}</span>;
}

/** Khung nền AI bọc nội dung AI. */
export function AiPanel({ children, label }: { children: React.ReactNode; label?: string }) {
  return (
    <section className="ai-panel stack" aria-label={label ?? 'Đề xuất của AI'}>
      <AiLabel {...(label && { text: label })} />
      {children}
    </section>
  );
}
