<script lang="ts">
  import { Badge } from '$components/ui/badge';
  import { printText } from '$lib/printI18n';
  import type { PrintJobStatus } from '$lib/types';

  let { status }: { status: PrintJobStatus } = $props();

  const tone: Record<PrintJobStatus, string> = {
    DRAFT: 'bg-neutral-soft text-neutral-ink',
    PENDING: 'bg-info-soft text-info-ink',
    CLAIMED: 'bg-info-soft text-info-ink',
    PRINTING: 'bg-primary-soft text-primary-ink',
    COMPLETED: 'bg-success-soft text-success-ink',
    FAILED: 'bg-danger-soft text-danger-ink',
    UNKNOWN: 'bg-warning-soft text-warning-ink',
  };
</script>

<!-- Same look as the inventory status badges. -->
<Badge class="{tone[status]} h-auto rounded-md px-1.75 py-0.5 text-micro font-bold uppercase tracking-[0.03em]">{$printText.statuses[status]}</Badge>
