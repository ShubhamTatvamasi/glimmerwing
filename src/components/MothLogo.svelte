<script lang="ts">
  export let className = '';
</script>

<svg class={className} viewBox="0 0 120 120" fill="none" aria-hidden="true">
  <g class="wings" fill="currentColor" stroke="#D8FFE9" stroke-width="1.5">
    <ellipse cx="37" cy="49" rx="22" ry="32" transform="rotate(-35 37 49)" />
    <ellipse cx="83" cy="49" rx="22" ry="32" transform="rotate(35 83 49)" />
  </g>
  <g fill="#D8BD6C">
    <ellipse cx="42" cy="78" rx="14" ry="20" transform="rotate(35 42 78)" />
    <ellipse cx="78" cy="78" rx="14" ry="20" transform="rotate(-35 78 78)" />
  </g>
  <ellipse cx="60" cy="62" rx="7" ry="31" fill="#FFF0B0" />
  <path d="M56 34Q41 14 35 25M64 34Q79 14 85 25" stroke="#FFF0B0" stroke-width="3" stroke-linecap="round" />
  <circle cx="60" cy="60" r="51" stroke="currentColor" stroke-opacity=".18" stroke-dasharray="2 7" />
</svg>
