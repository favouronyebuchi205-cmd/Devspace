import Link from "next/link";
import { authenticate } from "./actions";

type LoginPageProps = {
  searchParams: Promise<{ message?: string }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { message } = await searchParams;

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <Link href="/" className="mb-8 flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-700 text-white font-bold">D</span>
          <span className="text-xl font-bold tracking-tight text-slate-900">DEVSPACE</span>
        </Link>
        <p className="text-sm font-semibold text-emerald-700">YOUR CREATIVE WORKSPACE</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">Welcome to DEVSPACE</h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">Sign in to continue building, or create an account to get started.</p>

        {message ? (
          <p role="status" className="mt-5 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</p>
        ) : null}

        <form action={authenticate} className="mt-7 space-y-4">
          <div>
            <label htmlFor="email" className="mb-2 block text-sm font-medium text-slate-700">Email address</label>
            <input id="email" name="email" type="email" autoComplete="email" required className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" placeholder="you@example.com" />
          </div>
          <div>
            <label htmlFor="password" className="mb-2 block text-sm font-medium text-slate-700">Password</label>
            <input id="password" name="password" type="password" autoComplete="current-password" minLength={8} required className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" placeholder="At least 8 characters" />
          </div>
          <div className="grid grid-cols-2 gap-3 pt-2">
            <button name="intent" value="login" className="rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800">Sign in</button>
            <button name="intent" value="signup" className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">Create account</button>
          </div>
        </form>
        <p className="mt-6 text-center text-xs leading-5 text-slate-400">By continuing, you agree to use DEVSPACE responsibly. Keep your password private.</p>
      </section>
    </main>
  );
}
