'use client';

import { DatePicker } from '@/components/ui/DatePicker';
import { Select } from '@/components/ui/Select';

const TIME_OPTIONS = Array.from({ length: 48 }, (_, index) => {
  const hour = String(Math.floor(index / 2)).padStart(2, '0');
  const minute = String((index % 2) * 30).padStart(2, '0');
  return `${hour}:${minute}`;
});

const timeLabelFormatter = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit', hour12: true,
});

function todayInManila() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function AppointmentDateTimeFields({
  date,
  time,
  onDateChange,
  onTimeChange,
  dateLabel,
  timeLabel,
  dateHelperText,
  timeHelperText,
  timeOptions = TIME_OPTIONS,
  timeDisabled = false,
  minDate = todayInManila(),
  dateError,
  timeError,
  required = true,
}: {
  date: string;
  time: string;
  onDateChange: (value: string) => void;
  onTimeChange: (value: string) => void;
  dateLabel: string;
  timeLabel: string;
  dateHelperText: string;
  timeHelperText: string;
  timeOptions?: string[];
  timeDisabled?: boolean;
  minDate?: string;
  dateError?: string;
  timeError?: string;
  required?: boolean;
}) {
  return (
    <>
      <DatePicker
        label={dateLabel}
        name="appointmentDate"
        value={date}
        onChange={onDateChange}
        min={minDate}
        required={required}
        helperText={dateHelperText}
        error={dateError}
      />
      <Select
        label={timeLabel}
        className="min-h-11"
        name="appointmentTime"
        value={time}
        onValueChange={(value) => onTimeChange(value)}
        required={required}
        disabled={timeDisabled}
        helperText={timeHelperText}
        error={timeError}
      >
        <option value="">Select a time</option>
        {timeOptions.map((option) => (
          <option key={option} value={option}>
            {timeLabelFormatter.format(new Date(`2000-01-01T${option}:00+08:00`))}
          </option>
        ))}
      </Select>
    </>
  );
}
