import type { SupabaseClient } from '@supabase/supabase-js';
import type { CreatePeriodInput, PayrollClient, PayrollPeriod, Payslip } from './types';

/** Client gọi apps/api; mọi quyền kiểm tra lại ở API + RLS. */
export function createApiPayrollClient(supabase: SupabaseClient, apiUrl: string): PayrollClient {
  const base = apiUrl.replace(/\/$/, '');

  async function token(): Promise<string> {
    const { data, error } = await supabase.auth.getSession();
    const accessToken = data.session?.access_token;
    if (error || !accessToken) throw new Error('Phiên đăng nhập không hợp lệ.');
    return accessToken;
  }

  async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${await token()}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const payload = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
      throw new Error(payload?.error?.code ?? `HTTP_${res.status}`);
    }
    return (await res.json()) as T;
  }

  return {
    async listMyPayslips() {
      return (await call<{ payslips: Payslip[] }>('GET', '/payroll/payslips/me')).payslips;
    },
    async downloadPayslipPdf(payslipId, periodCode) {
      const res = await fetch(`${base}/payroll/payslips/${payslipId}/pdf`, {
        headers: { Authorization: `Bearer ${await token()}` },
      });
      if (!res.ok) throw new Error(`HTTP_${res.status}`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `phieu-luong-${periodCode}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    },
    async listPeriods() {
      return (await call<{ periods: PayrollPeriod[] }>('GET', '/payroll/periods')).periods;
    },
    async createPeriod(input: CreatePeriodInput) {
      return (await call<{ period: PayrollPeriod }>('POST', '/payroll/periods', input)).period;
    },
    async calculatePeriod(periodId) {
      return (await call<{ payslips: Payslip[] }>('POST', `/payroll/periods/${periodId}/calculate`)).payslips;
    },
    async listPeriodPayslips(periodId) {
      return (await call<{ payslips: Payslip[] }>('GET', `/payroll/periods/${periodId}/payslips`)).payslips;
    },
    async reauthenticate(password, totpCode) {
      const { data: userData } = await supabase.auth.getUser();
      const email = userData.user?.email;
      if (!email) throw new Error('Không xác định được tài khoản.');
      const { error: pwErr } = await supabase.auth.signInWithPassword({ email, password });
      if (pwErr) throw new Error('Mật khẩu không đúng.');
      const { data: factors, error: fErr } = await supabase.auth.mfa.listFactors();
      const factorId = factors?.totp.find((f) => f.status === 'verified')?.id;
      if (fErr || !factorId) throw new Error('Chưa bật MFA TOTP.');
      const { error: vErr } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: totpCode });
      if (vErr) throw new Error('Mã TOTP không đúng.');
    },
    async approvePeriod(periodId) {
      return (await call<{ period: PayrollPeriod }>('POST', `/payroll/periods/${periodId}/approve`, {})).period;
    },
    async lockPeriod(periodId) {
      return (await call<{ period: PayrollPeriod }>('POST', `/payroll/periods/${periodId}/lock`)).period;
    },
  };
}
