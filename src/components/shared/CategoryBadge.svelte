<script lang="ts">
  import type { Category } from '$lib/types';
  import { t } from '$lib/i18n';
  import { Badge } from '$components/ui/badge';

  const icons: Record<Category, string> = { top: '💩', mid: '🎵', low: '🧪' };
  const colors: Record<Category, string> = {
    top: 'border-category-top-border bg-category-top-bg text-category-top-ink',
    mid: 'border-category-mid-border bg-category-mid-bg text-category-mid-ink',
    low: 'border-category-low-border bg-category-low-bg text-category-low-ink',
  };

  let { category, iconOnly = false, compactOnMobile = false }: { category: Category; iconOnly?: boolean; compactOnMobile?: boolean } = $props();
</script>

<Badge variant="outline" class="{colors[category]} font-semibold tracking-[0.02em] {iconOnly
  ? compactOnMobile ? 'size-5 p-0 text-small leading-none min-mid:size-8 min-mid:text-title' : 'size-8 p-0 text-title leading-none'
  : 'text-small'}">{iconOnly ? icons[category] : $t.filter[category]}</Badge>
