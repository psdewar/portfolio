import { textBody } from "./ui";

export default function Segmented<T extends string>({
  label,
  name,
  value,
  options,
  onChange,
}: {
  label: string;
  name: string;
  value: T;
  options: { value: T; label: string; dot?: boolean }[];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{label}</legend>
      <div className="flex flex-wrap gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-900">
        {options.map((option) => (
          <label key={option.value} className="relative flex min-w-fit flex-1 cursor-pointer">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="peer sr-only"
            />
            <span
              className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-md px-2 text-center font-semibold text-neutral-500 peer-checked:bg-white peer-checked:text-neutral-900 peer-checked:shadow-sm peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-[#d4a553] dark:text-neutral-400 dark:peer-checked:bg-neutral-700 dark:peer-checked:text-white ${textBody}`}
            >
              {option.label}
              {option.dot && (
                <>
                  <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" />
                  <span className="sr-only">receiving</span>
                </>
              )}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
