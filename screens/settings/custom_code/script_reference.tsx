import { SCRIPT_EVENTS, SCRIPT_METHODS } from "@/common/viewer_script";
import { Box, Eyebrow } from "@/ui";

/** The methods and events a workspace script can use, beside the editor. */
export function ScriptReference() {
  return (
    <Box as="aside" aria-label="Script API reference" className="flex flex-col gap-2.5 p-[18px] text-sm min-[1101px]:sticky min-[1101px]:top-4">
      <h3 className="text-[15px]">Script API</h3>
      <p className="text-muted">
        Define <code>window.viewerReady = (api, platform) =&gt; {"{ … }"}</code>. It runs once when a flipbook opens.
      </p>

      <Eyebrow className="mt-1.5">Methods</Eyebrow>
      <dl className="m-0 flex flex-col gap-2.5">
        {SCRIPT_METHODS.map((method) => (
          <div key={method.sig}>
            <dt>
              <code className="text-xs text-accent">{method.sig}</code>
            </dt>
            <dd className="m-0 mt-0.5 text-muted">{method.help}</dd>
          </div>
        ))}
      </dl>

      <Eyebrow className="mt-1.5">Events</Eyebrow>
      <dl className="m-0 flex flex-col gap-2.5">
        {SCRIPT_EVENTS.map((event) => (
          <div key={event.name}>
            <dt>
              <code className="text-xs text-accent">{event.name}</code>
              <small className="block font-mono text-[11px] text-faint">{event.data}</small>
            </dt>
            <dd className="m-0 mt-0.5 text-muted">{event.help}</dd>
          </div>
        ))}
      </dl>
    </Box>
  );
}
