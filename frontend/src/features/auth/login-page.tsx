import { zodResolver } from '@hookform/resolvers/zod';
import { Boxes, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { normalizeApiError } from '@/api/errors';
import { Button } from '@/components/common/button';
import { FormField } from '@/components/forms/form-field';
import { useAuth } from '@/providers/auth-provider';

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(254),
  password: z.string().min(8, 'Password must be at least 8 characters').max(72, 'Password must be at most 72 characters')
    .refine((value) => new TextEncoder().encode(value).length <= 72, 'Password must be at most 72 bytes'),
});
type LoginValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [showPassword, setShowPassword] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ?? '/';
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginValues>({ resolver: zodResolver(loginSchema), mode: 'onBlur' });

  if (isAuthenticated) return <Navigate to="/" replace />;

  const submit = async (values: LoginValues) => {
    setSubmitError('');
    try {
      await login({ email: values.email.trim().toLowerCase(), password: values.password });
      navigate(from, { replace: true });
    } catch (error) {
      const normalized = normalizeApiError(error);
      setSubmitError(normalized.status === 401 ? 'Invalid email or password.' : normalized.message);
    }
  };

  return <main className="grid min-h-screen bg-white lg:grid-cols-[1fr_1fr]">
    <section className="relative hidden overflow-hidden bg-slate-950 px-12 py-14 text-white lg:flex lg:flex-col lg:justify-between xl:px-20">
      <div className="absolute -right-28 -top-28 size-[32rem] rounded-full border border-white/10" /><div className="absolute -right-8 -top-8 size-[24rem] rounded-full border border-white/10" />
      <div className="relative flex items-center gap-3"><span className="grid size-11 place-items-center rounded-xl bg-blue-500"><Boxes className="size-6" /></span><span className="text-xl font-bold">StockPilot</span></div>
      <div className="relative max-w-xl"><p className="mb-4 text-xs font-bold uppercase tracking-[0.22em] text-blue-300">Inventory, in control</p><h1 className="text-4xl font-bold leading-tight tracking-tight xl:text-5xl">One clear view of your operations.</h1><p className="mt-5 max-w-lg text-base leading-7 text-slate-300">A focused workspace for inventory, purchasing, sales and billing teams.</p></div>
      <p className="relative text-xs text-slate-500">Secure access to your StockPilot workspace</p>
    </section>
    <section className="flex min-h-screen items-center justify-center px-5 py-12 sm:px-10">
      <div className="w-full max-w-md">
        <div className="mb-10 flex items-center gap-3 lg:hidden"><span className="grid size-10 place-items-center rounded-xl bg-blue-600 text-white"><Boxes className="size-5" /></span><span className="text-lg font-bold text-slate-950">StockPilot</span></div>
        <div className="mb-8"><p className="text-sm font-semibold text-blue-700">Welcome back</p><h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Sign in to your account</h2><p className="mt-2 text-sm text-slate-500">Enter your work email and password to continue.</p></div>
        <form className="space-y-5" onSubmit={handleSubmit(submit)} noValidate>
          <div className="relative"><Mail className="pointer-events-none absolute left-3.5 top-[2.65rem] size-4 text-slate-400" aria-hidden="true" /><FormField label="Email address" type="email" autoComplete="username" placeholder="you@company.com" className="pl-10" error={errors.email?.message} {...register('email')} /></div>
          <div className="relative"><LockKeyhole className="pointer-events-none absolute left-3.5 top-[2.65rem] size-4 text-slate-400" aria-hidden="true" /><FormField label="Password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" className="pr-11 pl-10" error={errors.password?.message} {...register('password')} />
            <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword((value) => !value)} className="absolute right-2.5 top-[2.35rem] grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">{showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></div>
          {submitError && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700">{submitError}</div>}
          <Button type="submit" disabled={isSubmitting} className="w-full">{isSubmitting ? <><span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />Signing in…</> : 'Sign in'}</Button>
        </form>
        {submitError.includes('reach StockPilot') && <p className="mt-4 text-center text-xs text-slate-500">Make sure the StockPilot API is running, then try again.</p>}
      </div>
    </section>
  </main>;
}
