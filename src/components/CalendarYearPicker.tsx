interface Props {
  year: number;
  years: number[];
  onChange: (year: number) => void;
}

export default function CalendarYearPicker({ year, years, onChange }: Props) {
  return (
    <label className="mb-4 inline-flex items-center gap-3 text-sm font-medium">
      Kalenderår
      <select className="rounded-md border border-input bg-background px-3 py-2" value={year}
        onChange={event => onChange(Number(event.target.value))}>
        {years.map(option => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
  );
}
