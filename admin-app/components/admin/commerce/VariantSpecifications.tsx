import type { Dispatch, SetStateAction } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

type Specification = { key: string; value: string };

export function VariantSpecifications({ specifications, setSpecifications }: {
  specifications: Specification[];
  setSpecifications: Dispatch<SetStateAction<Specification[]>>;
}) {
  return (
    <fieldset className="space-y-3">
      <legend className="font-semibold">
        Specifications (optional)
      </legend>
      {specifications.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No specifications added.
        </p>
      )}
      {specifications.map((specification, index) => (
        <div
          key={index}
          className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] border-b pb-4 last:border-b-0 last:pb-0"
        >
          <Input
            label={`Specification ${index + 1} name`}
            value={specification.key}
            onChange={(event) =>
              setSpecifications((current) =>
                current.map((item, itemIndex) =>
                  itemIndex === index
                    ? { ...item, key: event.target.value }
                    : item,
                ),
              )
            }
            maxLength={80}
            placeholder="e.g. Color"
          />
          <Input
            label={`Specification ${index + 1} value`}
            value={specification.value}
            onChange={(event) =>
              setSpecifications((current) =>
                current.map((item, itemIndex) =>
                  itemIndex === index
                    ? { ...item, value: event.target.value }
                    : item,
                ),
              )
            }
            maxLength={500}
            placeholder="e.g. Matte black"
          />
          <Button
            type="button"
            variant="outline"
            aria-label={`Remove specification ${specification.key || index + 1}`}
            className="self-end"
            onClick={() =>
              setSpecifications((current) =>
                current.filter((_, itemIndex) => itemIndex !== index),
              )
            }
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        disabled={specifications.length >= 30}
        onClick={() =>
          setSpecifications((current) => [...current, { key: "", value: "" }])
        }
      >
        <Plus className="mr-2 size-4" aria-hidden="true" />
        Add specification
      </Button>
    </fieldset>
  );
}
