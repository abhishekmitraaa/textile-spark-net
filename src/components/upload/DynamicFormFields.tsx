import { FormField } from "@/data/sellerCategories";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { X, Check, ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { PlaceInput } from "@/components/upload/PlaceInput";
import { originOptionFor, type PlaceSuggestion } from "@/lib/placeSuggestions";

interface DynamicFormFieldsProps {
  fields: FormField[];
  values: Record<string, string | string[]>;
  onChange: (fieldId: string, value: string | string[]) => void;
}

/**
 * A category's own questions on the listing form and registration's first product. None of them is needed to list
 * (Mitra, 2026-12-20: only the photo and the name are), so no star is shown whatever `required` says.
 */
export const DynamicFormFields = ({ fields, values, onChange }: DynamicFormFieldsProps) => {
  // A place picked for the location sets Country of Origin when this form asks it (2026-12-17). The seller can still
  // change the answer afterwards; a typed place that wasn't picked leaves it alone.
  const origin = fields.find((f) => f.id === "originCountry");
  const onPlace = origin
    ? (p: PlaceSuggestion) => {
        const answer = originOptionFor(p.countryCode, origin.options);
        if (answer) onChange("originCountry", answer);
      }
    : undefined;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map((field) => (
        <FieldRenderer
          key={field.id}
          field={field}
          value={values[field.id]}
          onChange={(value) => onChange(field.id, value)}
          onPlace={onPlace}
        />
      ))}
    </div>
  );
};

interface FieldRendererProps {
  field: FormField;
  value: string | string[] | undefined;
  onChange: (value: string | string[]) => void;
  onPlace?: (place: PlaceSuggestion) => void;
}

const FieldRenderer = ({ field, value, onChange, onPlace }: FieldRendererProps) => {
  const containerClass = field.fullWidth ? "sm:col-span-2" : "";

  switch (field.type) {
    case "text":
      return (
        <div className={cn("space-y-2", containerClass)}>
          <Label htmlFor={field.id}>
            {field.label}
          </Label>
          {/* The listing's location suggests places as it's typed (2026-12-17). */}
          {field.id === "location" ? (
            <PlaceInput
              id={field.id}
              value={(value as string) || ""}
              onChange={(v) => onChange(v)}
              onPick={onPlace}
              placeholder={field.placeholder}
            />
          ) : (
            <Input
              id={field.id}
              value={(value as string) || ""}
              onChange={(e) => onChange(e.target.value)}
              placeholder={field.placeholder}
            />
          )}
        </div>
      );

    case "number":
      return (
        <div className={cn("space-y-2", containerClass)}>
          <Label htmlFor={field.id}>
            {field.label}
            {field.unit && <span className="ml-1 text-muted-foreground">({field.unit})</span>}
          </Label>
          <Input
            id={field.id}
            type="number"
            value={(value as string) || ""}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.placeholder}
          />
        </div>
      );

    case "textarea":
      return (
        <div className={cn("space-y-2", containerClass || "sm:col-span-2")}>
          <Label htmlFor={field.id}>
            {field.label}
          </Label>
          <Textarea
            id={field.id}
            value={(value as string) || ""}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.placeholder}
            className="min-h-[100px]"
          />
        </div>
      );

    case "select":
      return (
        <div className={cn("space-y-2", containerClass)}>
          <Label htmlFor={field.id}>
            {field.label}
          </Label>
          <Select value={(value as string) || ""} onValueChange={onChange}>
            {/* The label's htmlFor needs this id (SH-063): without it the dropdown had no name and tapping the label did nothing. */}
            <SelectTrigger id={field.id}>
              <SelectValue placeholder={`Select ${field.label.toLowerCase()}`} />
            </SelectTrigger>
            <SelectContent>
              {field.options?.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      );

    // A question with several answers is one dropdown line, with what's picked under it (Mitra, 2026-12-20: "put
    // everything on the dropdown"): thirty colour chips in a row made the form look endless.
    case "multiselect":
    case "size-selector":
      return <MultiChoice field={field} value={(value as string[]) || []} onChange={onChange} className={containerClass} />;

    case "checkbox": {
      const checked = value === "true";
      return (
        <div className={cn("flex items-center space-x-2", containerClass)}>
          <Checkbox
            id={field.id}
            checked={checked}
            onCheckedChange={(checked) => onChange(checked ? "true" : "false")}
          />
          <Label htmlFor={field.id} className="text-sm font-normal cursor-pointer">
            {field.label}
          </Label>
        </div>
      );
    }

    case "color-picker":
      return <MultiChoice field={field} value={(value as string[]) || []} onChange={onChange} className={containerClass} swatches />;

    default:
      return null;
  }
};

const BASIC_COLOURS = [
  "Black", "White", "Red", "Blue", "Green", "Yellow", "Orange", "Pink",
  "Purple", "Brown", "Grey", "Navy", "Beige", "Cream", "Maroon", "Teal",
];

function MultiChoice({ field, value, onChange, className, swatches = false }: {
  field: FormField; value: string[]; onChange: (value: string[]) => void; className?: string; swatches?: boolean;
}) {
  const options = field.options ?? (swatches ? BASIC_COLOURS : []);
  const toggle = (o: string) => onChange(value.includes(o) ? value.filter((v) => v !== o) : [...value, o]);
  return (
    <div className={cn("space-y-2", className)}>
      <Label htmlFor={field.id}>{field.label}</Label>
      <Popover>
        <PopoverTrigger asChild>
          <button
            id={field.id}
            type="button"
            className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-left text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <span className={cn(value.length === 0 && "text-muted-foreground")}>
              {value.length === 0 ? "Choose" : `${value.length} selected`}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="max-h-72 w-[var(--radix-popover-trigger-width)] overflow-y-auto p-1">
          <div role="group" aria-label={field.label}>
            {options.map((o) => {
              const on = value.includes(o);
              return (
                <button
                  key={o}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => toggle(o)}
                  className="flex min-h-[40px] w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent/10"
                >
                  <span className={cn(
                    "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                    on ? "border-accent bg-accent text-accent-foreground" : "border-input",
                  )}>
                    {on && <Check className="h-3 w-3" />}
                  </span>
                  {swatches && <span className={cn("h-3 w-3 shrink-0 rounded-full border", getColorClass(o))} />}
                  <span>{o}</span>
                </button>
              );
            })}
          </div>
        </PopoverContent>
      </Popover>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((o) => (
            <button
              key={o}
              type="button"
              aria-label={`Remove ${o}`}
              onClick={() => toggle(o)}
              className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2.5 py-1 text-xs font-medium text-accent"
            >
              <span>{o}</span>
              <X className="h-3 w-3" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Helper function to get color classes
const getColorClass = (color: string): string => {
  const colorMap: Record<string, string> = {
    Black: "bg-black",
    White: "bg-white",
    Red: "bg-red-500",
    Blue: "bg-blue-500",
    Green: "bg-green-500",
    Yellow: "bg-yellow-400",
    Orange: "bg-orange-500",
    Pink: "bg-pink-400",
    Purple: "bg-purple-500",
    Brown: "bg-amber-800",
    Grey: "bg-gray-500",
    Navy: "bg-blue-900",
    Beige: "bg-amber-100",
    Cream: "bg-amber-50",
    Maroon: "bg-red-900",
    Teal: "bg-teal-500",
    Tan: "bg-amber-300",
    Cognac: "bg-amber-700",
    Burgundy: "bg-red-800",
    Gold: "bg-yellow-500",
    Silver: "bg-gray-300",
    Tortoise: "bg-amber-600",
    Transparent: "bg-transparent border-dashed",
  };
  return colorMap[color] || "bg-gray-400";
};
