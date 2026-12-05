import { useEffect, useRef } from 'react';
import flatpickr from 'flatpickr';
import 'flatpickr/dist/flatpickr.min.css';
import '../styles/flatpickr-overrides.css';
import type { Instance } from 'flatpickr/dist/types/instance';

interface RichDatePickerProps {
  value: string;
  onChange: (date: string) => void;
  onClose?: () => void;
  enableTime?: boolean;
}

export default function RichDatePicker({ value, onChange, onClose, enableTime = false }: RichDatePickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const fpRef = useRef<Instance | null>(null);

  // Latest callbacks/value without re-creating the picker (it opens once on mount).
  const latest = useRef({ value, onChange, onClose });
  useEffect(() => {
    latest.current = { value, onChange, onClose };
  });

  useEffect(() => {
    if (!inputRef.current) return;

    const fp = flatpickr(inputRef.current, {
      defaultDate: latest.current.value,
      enableTime,
      dateFormat: enableTime ? "Y-m-d H:i" : "Y-m-d",
      appendTo: document.body,
      animate: false,
      onChange: (_, dateStr) => latest.current.onChange(dateStr),
      onClose: () => latest.current.onClose?.(),
    });
    fpRef.current = fp;
    fp.open();

    return () => {
      fp.destroy();
      fpRef.current = null;
    };
  }, [enableTime]);

  useEffect(() => {
    if (fpRef.current && value) {
      fpRef.current.setDate(value, false);
    }
  }, [value]);

  return <input ref={inputRef} type="hidden" />;
}
