<script lang="ts">
  import { onMount } from 'svelte';
  import Coil from '#lib/components/Coil.svelte';
  import Sheet from '#lib/components/Sheet.svelte';
  import { enablePushNotifications, getPushStatus, refreshPushTimezone } from '#lib/push.ts';
  import { coilState, changeCoil, clearPlan, createPlan, currentUser, initializeAuth, postponeChange, refill, signIn, signOut, signUp, updateDeadline } from '#lib/stores/coils.ts';
  import type { CoilEvent } from '#lib/types.ts';

  const DAY = 86_400_000;
  const RECENT_EVENTS = 3;

  // The page is prerendered without a plan: wait for the browser before choosing a screen.
  let ready = $state(false);
  let now = $state(new Date());
  let sheet = $state<'refill' | 'deadline' | 'account' | 'reset' | null>(null);
  let showAllEvents = $state(false);

  let coilCount = $state(10);
  let deadline = $state(toDateInput(new Date(Date.now() + 90 * DAY)));
  let refillAmount = $state(5);

  let authMode = $state<'sign-in' | 'sign-up'>('sign-in');
  let email = $state('');
  let password = $state('');
  let authMessage = $state('');
  let authLoading = $state(false);
  let pushLoading = $state(false);
  let pushStatus = $state<'enabled' | 'idle' | 'denied' | 'unsupported'>('idle');
  let pushMessage = $state('');

  const plan = $derived($coilState);
  const user = $derived($currentUser);
  const nextChange = $derived(plan ? new Date(plan.nextChangeAt) : null);
  const due = $derived(nextChange ? now >= nextChange : false);
  const postponed = $derived(plan?.postponeUntil ? now < new Date(plan.postponeUntil) : false);
  const progress = $derived.by(() => {
    if (!plan || !nextChange) return 0;
    const start = new Date(plan.currentCoilStartedAt).getTime();
    return Math.min(1, Math.max(0, (now.getTime() - start) / (nextChange.getTime() - start)));
  });
  const coilDays = $derived(plan && nextChange ? (nextChange.getTime() - new Date(plan.currentCoilStartedAt).getTime()) / DAY : 0);
  const events = $derived(plan ? (showAllEvents ? plan.events : plan.events.slice(0, RECENT_EVENTS)) : []);
  const draftInterval = $derived(deadline && coilCount >= 1
    ? Math.max(1, Math.ceil((new Date(deadline).getTime() - now.getTime()) / DAY)) / coilCount
    : null);
  const headline = $derived.by(() => {
    if (!nextChange) return '';
    if (due) return 'Change your coil now';
    const days = calendarDays(now, nextChange);
    if (days === 0) return 'Change your coil today';
    if (days === 1) return 'Change your coil tomorrow';
    return `Change your coil in ${days} days`;
  });

  function toDateInput(date: Date) {
    return date.toISOString().slice(0, 10);
  }

  function calendarDays(from: Date, to: Date) {
    const midnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    return Math.round((midnight(to) - midnight(from)) / DAY);
  }

  function formatDate(value: string) {
    const date = new Date(value);
    const year = date.getFullYear() === now.getFullYear() ? undefined : 'numeric';
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year }).format(date);
  }

  const formatMoment = (date: Date) => new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date);

  function formatInterval(days: number) {
    if (days < 1) return `${Math.round(days * 24)} hours`;
    const rounded = Number(days.toFixed(1));
    return rounded === 1 ? 'day' : `${rounded} days`;
  }

  function describeEvent(event: CoilEvent) {
    if (event.type === 'coil_change') return 'Changed coil';
    if (event.type === 'postpone') return 'Kept it one more day';
    return `Added ${event.amount} coil${event.amount === 1 ? '' : 's'}`;
  }

  function passwordRules(node: HTMLInputElement) {
    node.setAttribute('passwordrules', 'minlength: 6;');
  }

  onMount(() => {
    ready = true;
    void initializeAuth().then(refreshPushTimezone);
    void getPushStatus().then((status) => pushStatus = status);

    // The installed app stays open for days: keep the countdown current.
    const refresh = () => now = new Date();
    const resume = () => {
      refresh();
      if (document.visibilityState === 'visible') void refreshPushTimezone();
    };
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', resume);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', resume);
    };
  });

  function update(action: () => void) {
    action();
    now = new Date();
    sheet = null;
  }

  function submit(event: SubmitEvent, action: () => void) {
    event.preventDefault();
    update(action);
  }

  function openDeadline() {
    if (plan) deadline = plan.deadline.slice(0, 10);
    sheet = 'deadline';
  }

  function openAccount() {
    authMessage = '';
    pushMessage = '';
    sheet = 'account';
  }

  async function submitAuth() {
    if (!email || password.length < 6) {
      authMessage = 'Enter a valid email and a password with at least 6 characters.';
      return;
    }
    authLoading = true;
    const result = authMode === 'sign-in' ? await signIn(email, password) : await signUp(email, password);
    authLoading = false;
    if (result.error) {
      authMessage = result.error;
      return;
    }
    authMessage = authMode === 'sign-up' ? 'Account created. Check your inbox to confirm your email.' : '';
    if (authMode === 'sign-in') sheet = null;
  }

  async function enableNotifications() {
    pushLoading = true;
    const result = await enablePushNotifications();
    pushLoading = false;
    pushMessage = result.error ?? '';
    pushStatus = await getPushStatus();
  }
</script>

<svelte:head>
  <title>mycoil</title>
  <meta name="description" content="Know when to change your vape coil." />
</svelte:head>

<div class="page">
  <header class="topbar">
    <span class="brand">mycoil</span>
    {#if ready}<button class="link" onclick={openAccount}>{user ? 'Account' : 'Sign in'}</button>{/if}
  </header>

  {#if ready && plan && nextChange}
    <main>
      <figure>
        <Coil days={coilDays} {progress} label={`${Math.round(progress * 100)}% of this coil's planned life is used`} />
        <figcaption><span>Fitted {formatDate(plan.currentCoilStartedAt)}</span></figcaption>
      </figure>

      <h1>{headline}</h1>
      <p class="moment">{due ? 'It was due' : 'Due'} {formatMoment(nextChange)}</p>

      <div class="actions">
        <button class="button primary" onclick={() => update(changeCoil)}>I changed it</button>
        <button class="button" onclick={() => update(postponeChange)} disabled={postponed}>{postponed ? 'Kept one more day' : 'Keep it one more day'}</button>
      </div>

      <dl>
        <div><dt>Coils left</dt><dd>{plan.coilCount}</dd><button class="link" onclick={() => sheet = 'refill'}>Add coils</button></div>
        <div><dt>Last until</dt><dd>{formatDate(plan.deadline)}</dd><button class="link" onclick={openDeadline}>Change date</button></div>
        <div><dt>New coil every</dt><dd>{formatInterval(plan.intervalDays)}</dd></div>
      </dl>

      <section>
        <h2>History</h2>
        {#if events.length}
          <ul>
            {#each events as event (event.id)}<li><span>{describeEvent(event)}</span><time datetime={event.occurredAt}>{formatDate(event.occurredAt)}</time></li>{/each}
          </ul>
          {#if plan.events.length > RECENT_EVENTS}<button class="link" onclick={() => showAllEvents = !showAllEvents}>{showAllEvents ? 'Show less' : `Show all ${plan.events.length}`}</button>{/if}
        {:else}
          <p class="note">Your coil changes will be listed here.</p>
        {/if}
      </section>

      <button class="link quiet" onclick={() => sheet = 'reset'}>Start over</button>
    </main>
  {:else if ready}
    <main>
      <figure><Coil days={draftInterval ?? 10} progress={0} label="A new coil" /></figure>
      <h1>Know when to change your coil</h1>
      <form class="setup" onsubmit={(event) => submit(event, () => createPlan(coilCount, deadline))}>
        <label>Coils you have<input type="number" inputmode="numeric" min="1" required bind:value={coilCount} /></label>
        <label>Make them last until<input type="date" min={toDateInput(new Date(now.getTime() + DAY))} required bind:value={deadline} /></label>
        <p class="note">{draftInterval ? `That is a new coil every ${formatInterval(draftInterval)}.` : 'Fill in both to see your rhythm.'}</p>
        <button class="button primary">Start tracking</button>
      </form>
    </main>
  {/if}
</div>

{#if sheet === 'refill'}
  <Sheet title="Add coils" onclose={() => sheet = null}>
    <form onsubmit={(event) => submit(event, () => refill(refillAmount))}>
      <label>How many did you get?<input type="number" inputmode="numeric" min="1" required bind:value={refillAmount} /></label>
      <button class="button primary">Add coils</button>
    </form>
  </Sheet>
{:else if sheet === 'deadline'}
  <Sheet title="Change date" onclose={() => sheet = null}>
    <form onsubmit={(event) => submit(event, () => updateDeadline(deadline))}>
      <label>Make your coils last until<input type="date" min={toDateInput(new Date(now.getTime() + DAY))} required bind:value={deadline} /></label>
      <p class="note">Your rhythm is recalculated from the day you fitted your current coil.</p>
      <button class="button primary">Change date</button>
    </form>
  </Sheet>
{:else if sheet === 'reset'}
  <Sheet title="Start over?" onclose={() => sheet = null}>
    <p class="note">This deletes your plan and your whole history{user ? ', on all your devices' : ''}. You can't undo it.</p>
    <button class="button danger" onclick={() => update(clearPlan)}>Delete plan and history</button>
  </Sheet>
{:else if sheet === 'account'}
  <Sheet title={user ? 'Account' : authMode === 'sign-in' ? 'Sign in' : 'Create account'} onclose={() => sheet = null}>
    {#if user}
      <p class="note">Synced as {user.email}</p>
      {#if pushStatus === 'enabled'}
        <p>Reminders are on for this device.</p>
      {:else if pushStatus === 'denied'}
        <p>Reminders are blocked. Allow notifications for mycoil in your device settings.</p>
      {:else if pushStatus === 'unsupported'}
        <p>To get reminders on iPhone, add mycoil to your Home Screen and open it from there.</p>
      {:else}
        <button class="button primary" disabled={pushLoading} onclick={enableNotifications}>{pushLoading ? 'Turning on…' : 'Turn on reminders'}</button>
      {/if}
      {#if pushMessage}<p class="error" role="alert">{pushMessage}</p>{/if}
      <button class="button" onclick={() => { void signOut(); sheet = null; }}>Sign out</button>
    {:else}
      {#key authMode}
        <form id="auth-form" name="auth-form" method="post" action="/" autocomplete="on" onsubmit={(event) => { event.preventDefault(); void submitAuth(); }}>
          <p class="note">Sync your plan between devices and get reminders.</p>
          <label for="auth-email">Email<input id="auth-email" name="email" type="email" autocomplete="username" inputmode="email" bind:value={email} /></label>
          <label for="auth-password">Password<input use:passwordRules id="auth-password" name="password" type="password" autocomplete={authMode === 'sign-in' ? 'current-password' : 'new-password'} minlength="6" maxlength="72" bind:value={password} /></label>
          {#if authMessage}<p class="error" role="alert">{authMessage}</p>{/if}
          <button type="submit" class="button primary" disabled={authLoading}>{authLoading ? 'Working…' : authMode === 'sign-in' ? 'Sign in' : 'Create account'}</button>
          <button type="button" class="link" onclick={() => { authMode = authMode === 'sign-in' ? 'sign-up' : 'sign-in'; authMessage = ''; }}>{authMode === 'sign-in' ? 'Create an account' : 'I already have an account'}</button>
        </form>
      {/key}
    {/if}
  </Sheet>
{/if}
