<script lang="ts">
  // A coil seen from the side. Each wrap stands for one day of the current rhythm.
  let { days, progress, label }: { days: number; progress: number; label: string } = $props();

  const LEFT = 44;
  const RIGHT = 316;

  const count = $derived(Math.min(24, Math.max(4, Math.round(days))));
  const step = $derived((RIGHT - LEFT) / count);
  const wire = $derived(Math.min(13, step * 0.55));
  const burnt = $derived(Math.floor(progress * count));
  const wraps = $derived(Array.from({ length: count }, (_, index) => {
    const x = LEFT + index * step;
    return {
      front: `M${x} 116L${x + step * 0.8} 34`,
      back: `M${x + step * 0.8} 34L${x + step} 116`,
      state: progress >= 1 || index === burnt ? 'hot' : index < burnt ? 'burnt' : 'fresh'
    };
  }));
</script>

<svg class="coil" viewBox="0 0 360 150" role="img" aria-label={label}>
  <path class="back" d={`M${LEFT} 116V146M${RIGHT - step * 0.2} 34V4`} stroke-width={wire * 0.8} />
  {#each wraps.slice(0, -1) as wrap}
    <path class="back" d={wrap.back} stroke-width={wire * 0.8} />
  {/each}
  <path class="wick" d="M4 62C20 54 32 58 44 58H316C330 58 342 52 356 60C351 68 358 76 353 84C359 92 350 96 352 100C338 94 328 96 316 96H44C30 96 20 100 6 94C11 86 3 80 8 74C2 70 8 66 4 62Z" />
  {#each wraps as wrap, index}
    <path class="wrap {wrap.state}" d={wrap.front} stroke-width={wire} style:transition-delay={`${index * 35}ms`} />
  {/each}
</svg>

<style>
  .coil { display: block; width: 100%; height: auto; overflow: visible; }
  path { fill: none; stroke-linecap: round; stroke-linejoin: round; }
  .back { stroke: var(--wire-back); }
  .wick { fill: var(--cotton); }
  .wrap { transition: stroke .4s ease-out; }
  .fresh { stroke: var(--wire); }
  .burnt { stroke: var(--burnt); }
  .hot { stroke: var(--heat); }
</style>
