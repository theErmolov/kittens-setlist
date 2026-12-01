import { below } from '$lib/breakpoints';

/**
 * Native `title` tooltips are for a pointer on big screens only: on the small and mid tiers (touch devices, small laptops)
 * they are removed from the DOM (kept in `data-title`, put back on big) so no tooltip appears. A bare icon keeps its
 * accessible name: the title becomes its `aria-label` when it has neither text nor a label of its own.
 */
export function suppressNativeTitles(): () => void {
  const query = below('big');
  const hide = (root: ParentNode) => {
    const els = [...root.querySelectorAll<HTMLElement>('[title]'), ...(root instanceof HTMLElement && root.hasAttribute('title') ? [root] : [])];
    for (const el of els) {
      const title = el.getAttribute('title')!;
      if (!el.hasAttribute('aria-label') && !el.textContent?.trim()) el.setAttribute('aria-label', title);
      el.dataset.title = title;
      el.removeAttribute('title');
    }
  };
  const restore = () => {
    for (const el of document.querySelectorAll<HTMLElement>('[data-title]')) {
      el.setAttribute('title', el.dataset.title!);
      delete el.dataset.title;
    }
  };
  const observer = new MutationObserver(mutations => {
    for (const m of mutations) {
      if (m.type === 'attributes') hide(m.target as HTMLElement);
      else for (const node of m.addedNodes) if (node instanceof HTMLElement) hide(node);
    }
  });
  const sync = () => {
    observer.disconnect();
    if (query.matches) {
      hide(document.body);
      observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['title'] });
    } else restore();
  };
  query.addEventListener('change', sync);
  sync();
  return () => { query.removeEventListener('change', sync); observer.disconnect(); };
}
