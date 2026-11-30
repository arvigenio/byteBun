import { yupResolver } from '@hookform/resolvers/yup';
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { authHttp, toError, useAcceptInvitationMutation, useConfigQuery, useInvitationQuery, useMeQuery, useMyInvitationsQuery, useOnboardingMutation } from '../api.js';
import { Centered } from '../AppGate.jsx';
import { detectTimeZone, slugify, timeZones } from '../lib/format.js';
import { codeSchema, emailSchema, onboardingSchema } from '../lib/schemas.js';
import { go, landingUrl, safeNext, signInUrl, surface, welcomeUrl } from '../lib/surface.js';
import { Scatter } from '../components/Scatter.jsx';
import { Button, Field, Input, Loading, Select } from '../ui.jsx';

/** Which product this sign-in is for (the host): bookings.* is Bookings and Events. */
const BRAND = {
  bookings: { name: 'Byte Bun Bookings', tag: 'Bookings & Events', icon: '/client/bookings-icon.svg', signIn: 'Sign in to Bookings & Events', about: 'Manage your appointments, booking page and events.' },
  portal: { name: 'Byte Bun Client Portal', tag: null, icon: '/client/portal-icon.svg', signIn: 'Sign in to your client portal', about: null },
  accounts: { name: 'Byte Bun', tag: null, icon: '/client/accounts-icon.svg', signIn: 'Sign in to Byte Bun', about: null },
}[surface] ?? { name: 'Byte Bun', tag: null, icon: '/client/accounts-icon.svg', signIn: 'Sign in to Byte Bun', about: null };

function AuthCard({ title, subtitle, children }) {
  return (
    <main className="relative grid min-h-screen place-items-center px-4 py-10">
      <Scatter set={surface === 'accounts' ? 'security' : 'bookings'} />
      <div className="relative w-full max-w-md">
        <div className="mb-6 flex flex-col items-center gap-2">
          <div className="flex items-center gap-2.5">
            <img src={BRAND.icon} alt="" className="size-9 rounded-lg" />
            <span className="text-lg font-semibold">{BRAND.name}</span>
          </div>
          {BRAND.tag && <span className="rounded-full bg-brand-soft px-3 py-0.5 text-xs font-semibold tracking-wide text-brand">{BRAND.tag}</span>}
        </div>
        <div className="rounded-card border border-line bg-surface p-7 shadow-sm mobile:p-5">
          <h1 className="text-xl font-semibold">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
        <p className="mt-6 text-center text-xs text-faint">
          Powered by{' '}
          <a href="https://bytebuntech.com" target="_blank" rel="noreferrer" className="font-semibold text-muted underline-offset-2 hover:text-ink hover:underline">
            Byte Bun Tech
          </a>
        </p>
      </div>
    </main>
  );
}

/**
 * "/" on accounts (and bookings): send the person where they belong. `guest`: what to show
 * someone who isn't signed in (the bookings product page) instead of the sign-in page.
 */
export function AccountsHome({ guest = null }) {
  const { data: cfg } = useConfigQuery();
  const me = useMeQuery();
  const isGuest = me.error?.status === 401;
  const hasGuestPage = !!guest;
  useEffect(() => {
    if (!cfg) return;
    if (isGuest) {
      if (!hasGuestPage) go(signInUrl(cfg, landingUrl(cfg, null)));
    } else if (me.data && !me.data.business) go(welcomeUrl(cfg));
    else if (me.data) go(landingUrl(cfg, me.data.business));
  }, [cfg, me.data, isGuest, hasGuestPage]);
  if (isGuest && guest) return guest;
  return <Loading screen />;
}

/** Email -> 6-digit code. New emails get an account on their first sign-in. */
export function SignInPage() {
  const { data: cfg } = useConfigQuery();
  const me = useMeQuery();
  const [email, setEmail] = useState(null);
  const next = new URLSearchParams(window.location.search).get('next');

  /** Where a signed-in person goes: ?next (one of our hosts), else their app (or /welcome). */
  const leave = (who) => {
    const to = safeNext(next, cfg);
    // No business yet: back to the invitation they opened, else /welcome (invitations or setup).
    const isInvite = !!to && new URL(to).pathname.startsWith('/invite/');
    if (who && !who.business && !isInvite) return go(welcomeUrl(cfg));
    go(to ?? landingUrl(cfg, who?.business));
  };

  // Already signed in (e.g. opened /sign-in again): straight to the app, no form.
  const signedIn = !!me.data && !me.error;
  useEffect(() => {
    if (cfg && signedIn) leave(me.data);
  }, [cfg, signedIn]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = async () => {
    // Freshly signed in: decide where to go.
    const fresh = await fetch('/api/client/me', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null));
    leave(fresh);
  };

  if (!cfg || me.isLoading || signedIn) return <Loading screen label={signedIn ? 'You’re signed in. Opening your app…' : undefined} />;

  return (
    <AuthCard title={email ? 'Check your email' : BRAND.signIn} subtitle={email ? `We sent a 6-digit code to ${email}.` : `${BRAND.about ? `${BRAND.about} ` : ''}New here? Enter your email and we’ll create your free account.`}>
      {email ? <CodeStep email={email} onBack={() => setEmail(null)} onDone={finish} /> : <EmailStep onSent={setEmail} />}
    </AuthCard>
  );
}

function EmailStep({ onSent }) {
  const { register, handleSubmit, setError, formState } = useForm({ resolver: yupResolver(emailSchema) });
  const submit = handleSubmit(async ({ email }) => {
    try {
      await authHttp.post('/email-otp/send-verification-otp', { email: email.toLowerCase(), type: 'sign-in' });
      onSent(email.toLowerCase());
    } catch (err) {
      setError('email', { message: toError(err).message });
    }
  });
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <Field label="Email" error={formState.errors.email?.message}>
        {(a) => <Input {...a} type="email" autoComplete="email" autoFocus placeholder="you@yourbusiness.com" {...register('email')} />}
      </Field>
      <Button type="submit" size="lg" loading={formState.isSubmitting}>
        Email me a code
      </Button>
      <p className="text-center text-xs text-faint">No password needed. We’ll email you a one-time code.</p>
    </form>
  );
}

function CodeStep({ email, onBack, onDone }) {
  const { register, handleSubmit, setError, formState } = useForm({ resolver: yupResolver(codeSchema) });
  const [resent, setResent] = useState(false);
  const submit = handleSubmit(async ({ otp }) => {
    try {
      await authHttp.post('/sign-in/email-otp', { email, otp: otp.trim() });
      await onDone();
    } catch (err) {
      setError('otp', { message: toError(err).message });
    }
  });
  const resend = async () => {
    try {
      await authHttp.post('/email-otp/send-verification-otp', { email, type: 'sign-in' });
      setResent(true);
    } catch (err) {
      setError('otp', { message: toError(err).message });
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <Field label="Code" error={formState.errors.otp?.message}>
        {(a) => <Input {...a} inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6} className="text-center font-mono text-2xl tracking-[0.4em]" {...register('otp')} />}
      </Field>
      <Button type="submit" size="lg" loading={formState.isSubmitting}>
        Sign in
      </Button>
      <div className="flex justify-between text-sm">
        <button type="button" onClick={onBack} className="cursor-pointer text-muted hover:text-ink">
          Use another email
        </button>
        <button type="button" onClick={resend} disabled={resent} className="cursor-pointer text-brand disabled:text-faint">
          {resent ? 'Code sent again' : 'Send a new code'}
        </button>
      </div>
    </form>
  );
}

/** Signed in without a business: join the team(s) that invited them, or set up a new business. */
export function WelcomePage() {
  const { data: cfg } = useConfigQuery();
  const me = useMeQuery();
  const invites = useMyInvitationsQuery(undefined, { skip: !me.data });
  const [creating, setCreating] = useState(false);
  const signedOut = me.error?.status === 401;
  useEffect(() => {
    if (cfg && signedOut) go(signInUrl(cfg));
  }, [cfg, signedOut]);

  if (!cfg || signedOut) return <Loading screen />;
  // Never fall through to the setup form when we couldn't tell whether they were invited.
  const error = me.error || invites.error;
  if (error) {
    return (
      <Centered title="Something went wrong" action={<Button onClick={() => (me.error ? me.refetch() : invites.refetch())}>Try again</Button>}>
        {error.message}
      </Centered>
    );
  }
  if (!me.data || !invites.data) return <Loading screen />;
  if (invites.data.length && !creating) return <InvitationChoice cfg={cfg} email={me.data.user.email} invitations={invites.data} onCreate={() => setCreating(true)} />;
  return <BusinessSetup cfg={cfg} me={me.data} invitations={invites.data} onBack={() => setCreating(false)} />;
}

/** "You've been invited": accept one, or create a new business instead. */
function InvitationChoice({ cfg, email, invitations, onCreate }) {
  const [accept] = useAcceptInvitationMutation();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const join = async (id) => {
    setBusy(id);
    setError(null);
    const r = await accept(id);
    // Stays busy while the app opens.
    if (!r.error) return go(landingUrl(cfg, null));
    setBusy(null);
    setError(r.error.message);
  };
  const one = invitations.length === 1 ? invitations[0] : null;
  return (
    <AuthCard
      title="Good news, you’re invited!"
      subtitle={`${one ? `${one.businessName} would love to have you on their team.` : `${invitations.length} businesses would love to have you on their team.`} Would you like to join ${one ? 'them' : 'one of them'}, or open your own business?`}
    >
      <p className="mb-3 text-xs break-words text-faint">Signed in as {email}</p>
      <ul className="flex flex-col gap-3">
        {invitations.map((i) => (
          <li key={i.id} className="rounded-card border border-line p-4">
            <p className="font-semibold break-words">{i.businessName}</p>
            <p className="mt-0.5 text-sm break-words text-muted">
              {i.inviter} invited you as {i.roleName}.
            </p>
            <Button className="mt-3 w-full" loading={busy === i.id} disabled={!!busy} onClick={() => join(i.id)}>
              Accept invitation
            </Button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="my-5 flex items-center gap-3 text-xs text-faint">
        <span className="h-px flex-1 bg-line" />
        or
        <span className="h-px flex-1 bg-line" />
      </div>
      <Button variant="secondary" size="lg" className="w-full" disabled={!!busy} onClick={onCreate}>
        Open my own business
      </Button>
      <p className="mt-3 text-center text-xs text-faint">If you open your own business, {one ? 'this invitation' : 'these invitations'} will be declined automatically.</p>
    </AuthCard>
  );
}

/** New business setup (free plan): name, business, booking link, time zone (detected). */
function BusinessSetup({ cfg, me, invitations, onBack }) {
  const [onboard] = useOnboardingMutation();
  const zones = useMemo(() => timeZones(), []);
  const { register, handleSubmit, setValue, watch, setError, formState } = useForm({
    resolver: yupResolver(onboardingSchema),
    defaultValues: { firstName: '', lastName: '', businessName: '', slug: '', timeZone: detectTimeZone() },
  });
  const [slugTouched, setSlugTouched] = useState(false);
  const businessName = watch('businessName');
  const slug = watch('slug');
  useEffect(() => {
    if (!slugTouched) setValue('slug', slugify(businessName));
  }, [businessName, slugTouched, setValue]);
  useEffect(() => {
    const [first, ...rest] = (me.user?.name ?? '').trim().split(/\s+/);
    if (first) {
      setValue('firstName', first);
      setValue('lastName', rest.join(' '));
    }
  }, [me, setValue]);

  const bookingsHost = new URL(cfg.bookingsUrl).host;

  const submit = handleSubmit(async (values) => {
    const res = await onboard(values);
    if (res.error) {
      for (const [k, v] of Object.entries(res.error.fields ?? {})) setError(k, { message: v });
      if (!Object.keys(res.error.fields ?? {}).length) setError('businessName', { message: res.error.message });
      return;
    }
    go(`${cfg.bookingsUrl}/app?welcome=1`);
  });

  return (
    <AuthCard title="Set up your business" subtitle="Your free booking page is ready in a minute. You can change everything later.">
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {!!invitations.length && (
          <p className="rounded-card border border-line bg-brand-soft p-3 text-sm break-words">
            {invitations.length === 1 ? `Creating your business will decline the invitation from ${invitations[0].businessName}.` : `Creating your business will decline your ${invitations.length} invitations.`} Changed your mind? You can still go back and join.
          </p>
        )}
        <div className="grid gap-4 desktop:grid-cols-2">
          <Field label="First name" error={formState.errors.firstName?.message}>
            {(a) => <Input {...a} autoComplete="given-name" {...register('firstName')} />}
          </Field>
          <Field label="Last name" error={formState.errors.lastName?.message}>
            {(a) => <Input {...a} autoComplete="family-name" {...register('lastName')} />}
          </Field>
        </div>
        <Field label="Company name" error={formState.errors.businessName?.message}>
          {(a) => <Input {...a} placeholder="Northside Studio" {...register('businessName')} />}
        </Field>
        <Field label="Booking link" error={formState.errors.slug?.message} hint={`${bookingsHost}/${slug || 'your-business'}`}>
          {(a) => <Input {...a} {...register('slug', { onChange: () => setSlugTouched(true) })} />}
        </Field>
        <Field label="Time zone" hint="Detected from this device. Customers see times in this zone." error={formState.errors.timeZone?.message}>
          {(a) => (
            <Select {...a} {...register('timeZone')}>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z.replace(/_/g, ' ')}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Button type="submit" size="lg" loading={formState.isSubmitting}>
          Create my booking page
        </Button>
        {!!invitations.length && (
          <button type="button" onClick={onBack} className="cursor-pointer text-sm text-muted hover:text-ink">
            {invitations.length === 1 ? 'Back to my invitation' : 'Back to my invitations'}
          </button>
        )}
      </form>
    </AuthCard>
  );
}

export function InvitePage({ id }) {
  const { data: cfg } = useConfigQuery();
  const me = useMeQuery();
  const inv = useInvitationQuery(id, { skip: !me.data });
  const [accept, acceptState] = useAcceptInvitationMutation();
  useEffect(() => {
    if (cfg && me.error?.status === 401) go(signInUrl(cfg));
  }, [cfg, me.error]);
  if (!cfg || me.isLoading || inv.isLoading) return <Loading screen />;
  if (inv.error) {
    const on = me.data?.business ? landingUrl(cfg, me.data.business) : welcomeUrl(cfg);
    return (
      <Centered title="Invitation" action={<Button onClick={() => go(on)}>Continue</Button>}>
        {inv.error.message}
      </Centered>
    );
  }
  if (!inv.data) return <Loading screen />;
  return (
    <AuthCard title={`Join ${inv.data.businessName}`} subtitle={`${inv.data.inviter} invited you as ${inv.data.roleName}.`}>
      <Button
        size="lg"
        className="w-full"
        loading={acceptState.isLoading}
        onClick={async () => {
          const r = await accept(id);
          if (!r.error) go(landingUrl(cfg, null));
        }}
      >
        Accept invitation
      </Button>
      {acceptState.error && <p className="mt-3 text-sm text-danger">{acceptState.error.message}</p>}
    </AuthCard>
  );
}
