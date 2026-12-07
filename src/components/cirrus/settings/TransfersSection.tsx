import { Group, Row, Select } from "@/components/nova/SettingsRows";
import { DEFAULT_CONCURRENCY, MAX_CONCURRENCY, setConcurrency, useQueueControls } from "@/lib/cirrus/transfers";
import { ResetButton } from "./ResetButton";

/* Settings › Transfers: the queue's old − 3 + stepper as a select
   (STYLEGUIDE.md › Transfers and Log › Parallel transfers). */

const OPTIONS = Array.from({ length: MAX_CONCURRENCY }, (_, i) => ({ value: i + 1, label: String(i + 1) }));

export function TransfersSection() {
  const { concurrency } = useQueueControls();
  return (
    <Group>
      <Row label="Transfer files at once" description="Runs this many uploads and downloads side by side.">
        <div className="flex items-center gap-3 flex-shrink-0">
          {concurrency !== DEFAULT_CONCURRENCY && (
            <ResetButton what="Transfer files at once" onClick={() => setConcurrency(DEFAULT_CONCURRENCY)} />
          )}
          <Select<number> label="Transfer files at once" value={concurrency} options={OPTIONS} onChange={setConcurrency} />
        </div>
      </Row>
    </Group>
  );
}
