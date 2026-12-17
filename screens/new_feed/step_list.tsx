import { cn } from "@/common/cn";

/** The three steps of connecting a feed; the ones reached are highlighted. */
export function StepList({ reached }: { reached: number }) {
  const steps = ["Source", "Columns", "Name and schedule"];

  return (
    <ol className="m-0 flex list-none flex-wrap gap-2 p-0">
      {steps.map((step, index) => (
        <li key={step} className={cn("rounded-full px-3 py-[5px] text-[12.5px] font-semibold", index < reached ? "bg-accent-soft text-accent" : "bg-surface-2 text-faint")}>
          {index + 1}. {step}
        </li>
      ))}
    </ol>
  );
}
