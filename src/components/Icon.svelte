<script lang="ts">
  export let name: 'sound' | 'mute' | 'pause' | 'play' | 'settings' | 'close' | 'arrow' | 'dash';
  export let size = 20;
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  {#if name === 'sound'}
    <path d="M11 5 6 9H3v6h3l5 4V5Z" /><path d="M15 8a5 5 0 0 1 0 8M18 5a9 9 0 0 1 0 14" />
  {:else if name === 'mute'}
    <path d="M11 5 6 9H3v6h3l5 4V5Z" /><path d="m16 9 5 6m0-6-5 6" />
  {:else if name === 'pause'}
    <path d="M8 5v14M16 5v14" stroke-width="3" />
  {:else if name === 'play'}
    <path d="m8 5 11 7-11 7V5Z" />
  {:else if name === 'settings'}
    <circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.56V21h-4v-.08A1.7 1.7 0 0 0 8.96 19.4a1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.56-1.03H3v-4h.08A1.7 1.7 0 0 0 4.6 8.96a1.7 1.7 0 0 0-.34-1.88l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1.03-1.56V3h4v.08A1.7 1.7 0 0 0 15.04 4.6a1.7 1.7 0 0 0 1.88-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0 0 19.4 9c.16.61.7 1.02 1.56 1.03H21v4h-.08A1.7 1.7 0 0 0 19.4 15Z" />
  {:else if name === 'close'}
    <path d="m6 6 12 12M18 6 6 18" />
  {:else if name === 'arrow'}
    <path d="M5 12h14m-5-5 5 5-5 5" />
  {:else if name === 'dash'}
    <path d="m13 2-8 12h6l-1 8 9-13h-6V2Z" />
  {/if}
</svg>
