<script lang="ts">
  import type { Snippet } from 'svelte';

  let { title, onclose, children }: { title: string; onclose: () => void; children: Snippet } = $props();

  function openModal(node: HTMLDialogElement) {
    node.showModal();
    // Announce the title first instead of highlighting the close button.
    node.querySelector('h2')?.focus();
  }
</script>

<dialog use:openModal {onclose} aria-labelledby="sheet-title" onclick={(event) => event.target === event.currentTarget && event.currentTarget.close()}>
  <div class="sheet">
    <header>
      <h2 id="sheet-title" tabindex="-1">{title}</h2>
      <button type="button" class="link" onclick={onclose}>Close</button>
    </header>
    {@render children()}
  </div>
</dialog>

<style>
  dialog { width: 100%; max-width: 30rem; max-height: 85dvh; margin: auto auto 0; padding: 0; overflow: auto; color: inherit; background: var(--raised); border: 0; border-radius: 1.25rem 1.25rem 0 0; }
  dialog[open] { animation: rise .24s cubic-bezier(.2, .8, .2, 1); }
  dialog::backdrop { background: rgb(20 14 28 / .55); }
  .sheet { padding: 1.5rem 1.5rem calc(1.5rem + env(safe-area-inset-bottom)); }
  h2:focus { outline: none; }
  header { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; }
  @keyframes rise { from { transform: translateY(2rem); opacity: 0; } }
  @media (min-width: 40rem) { dialog { margin: auto; border-radius: 1.25rem; } }
</style>
