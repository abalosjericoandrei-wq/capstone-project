import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export function toLocalDateTime(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

export function DiscountValidityFields({ startsAt, endsAt, startTime, invalidRange, setStartsAt, setEndsAt }: {
  startsAt: string;
  endsAt: string;
  startTime: string | null;
  invalidRange: boolean;
  setStartsAt: (value: string) => void;
  setEndsAt: (value: string) => void;
}) {
  function setEndInDays(days: number) {
    const end = startTime ? new Date(startTime) : new Date();
    end.setDate(end.getDate() + days);
    setEndsAt(toLocalDateTime(end));
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="min-w-0 space-y-2">
        <Input
          label="Starts at"
          name="startsAt"
          type="datetime-local"
          value={startsAt}
          onChange={(event) => setStartsAt(event.target.value)}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setStartsAt(toLocalDateTime(new Date()))}
        >
          Start now
        </Button>
      </div>
      <div className="min-w-0 space-y-2">
        <Input
          label="Ends at"
          name="endsAt"
          type="datetime-local"
          value={endsAt}
          min={startsAt || undefined}
          onChange={(event) => setEndsAt(event.target.value)}
          error={
            invalidRange
              ? "Ends at must be on or after Starts at."
              : undefined
          }
        />
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setEndInDays(7)}
          >
            +7 days
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setEndInDays(30)}
          >
            +30 days
          </Button>
        </div>
      </div>
    </div>
  );
}
