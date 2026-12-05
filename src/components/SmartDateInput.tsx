import { useState, Suspense, lazy, useEffect, useRef } from 'react';
import { Calendar } from 'lucide-react';
import { cn } from '../lib/utils';
import { formatJournalDate } from '../lib/date';

// Lazy load the heavy picker
const RichDatePicker = lazy(() => import('./RichDatePicker'));

interface SmartDateInputProps {
  value: string;
  onChange: (date: string) => void;
  placeholder?: string;
  enableTime?: boolean;
  className?: string;
}

export default function SmartDateInput({
  value,
  onChange,
  placeholder = "Select date",
  enableTime = false,
  className
}: SmartDateInputProps) {
  const [showPicker, setShowPicker] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Phones get the native picker
    setIsMobile(/Mobi|Android/i.test(navigator.userAgent));
  }, []);

  const preloadPicker = () => {
    import('./RichDatePicker');
  };

  if (isMobile) {
    return (
      <div className={cn("relative", className)}>
        <input
          type={enableTime ? "datetime-local" : "date"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label="Entry date"
          className="w-full bg-transparent border border-line rounded-lg px-3 py-2 text-sm text-ink focus:outline-none focus:border-accent"
        />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={cn("relative inline-block", className)}
      onMouseEnter={preloadPicker}
      onFocus={preloadPicker}
    >
      <button
        type="button"
        onClick={() => setShowPicker(true)}
        aria-label="Choose entry date"
        className="flex items-center gap-2 w-full bg-transparent border border-line rounded-lg px-3 py-2 text-sm text-ink hover:bg-line/50 transition-colors text-left tabular-nums"
      >
        <Calendar className="w-4 h-4 text-ink-soft" aria-hidden="true" />
        <span className={cn("flex-1 truncate", !value && "text-ink-soft")}>
          {value ? formatJournalDate(value, enableTime) : placeholder}
        </span>
      </button>

      {showPicker && (
        <Suspense fallback={null}>
          <RichDatePicker
            value={value}
            onChange={onChange}
            onClose={() => setShowPicker(false)}
            enableTime={enableTime}
          />
        </Suspense>
      )}
    </div>
  );
}
