import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Mail, ShieldCheck, UserCheck, ArrowRight } from 'lucide-react';
import { useAuth } from '@/client/hooks/use-auth';
import { Button, Card, Input, Label } from '@/client/components/ui/primitives';

export function LoginPage() {
  const { login, demoQuickLoginEnabled } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const performLogin = async (loginEmail: string, loginPass: string) => {
    setError('');
    setSubmitting(true);
    try {
      await login(loginEmail, loginPass);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F4F6F9] px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" />
              <path d="M3 7l9 5 9-5" />
              <path d="M12 12v10" />
            </svg>
          </div>
          <h1 className="mt-3 text-xl font-bold tracking-tight text-slate-900">
            Sai Granito Natural Stone Exports
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Enterprise Multi-Lot Inventory & Sales Control System
          </p>
        </div>

        <Card className="p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Sign in to your account</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Centralized D1 stock ledger with role-based permissions.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void performLogin(email, password);
            }}
            className="mt-5 space-y-4"
          >
            <div>
              <Label htmlFor="login-email">Email Address</Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  className="pl-9"
                  placeholder="name@saigranito.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </div>

            <div>
              <Label htmlFor="login-password">Password</Label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <Input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  className="pl-9"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <Button type="submit" className="w-full" size="lg" disabled={submitting}>
              {submitting ? 'Signing in...' : 'Sign In'}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          {demoQuickLoginEnabled && (
            <div className="mt-6 border-t border-slate-100 pt-4">
              <p className="mb-2.5 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Quick Demo Access
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setEmail('admin@saigranito.com');
                    setPassword('Admin@1234');
                    void performLogin('admin@saigranito.com', 'Admin@1234');
                  }}
                  className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/50"
                >
                  <ShieldCheck className="h-4 w-4 shrink-0 text-blue-600" />
                  <div>
                    <div className="text-xs font-semibold text-slate-900">Admin Demo</div>
                    <div className="text-[10px] text-slate-500">Full Control</div>
                  </div>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setEmail('sales1@saigranito.com');
                    setPassword('Sales@1234');
                    void performLogin('sales1@saigranito.com', 'Sales@1234');
                  }}
                  className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/50"
                >
                  <UserCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                  <div>
                    <div className="text-xs font-semibold text-slate-900">Salesman Demo</div>
                    <div className="text-[10px] text-slate-500">Hold & Sell</div>
                  </div>
                </button>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
