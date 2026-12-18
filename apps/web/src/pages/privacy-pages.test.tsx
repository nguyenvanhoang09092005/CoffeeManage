import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PrivacyProvider } from '../features/privacy/privacy-context';
import {
  CURRENT_CONSENT_VERSION,
  type ConsentRecord,
  type DataRequestRecord,
  type PrivacyClient,
  type RetentionRunRecord,
} from '../features/privacy/types';
import AdminPrivacyPage from './AdminPrivacyPage';
import PrivacyPage from './PrivacyPage';

function makePrivacyClient(overrides?: Partial<PrivacyClient>): PrivacyClient {
  const consents: ConsentRecord[] = [];
  const requests: DataRequestRecord[] = [
    {
      id: 'req-11111111',
      userId: 'user-staff-1',
      kind: 'access',
      status: 'pending',
      reason: 'Xem toàn bộ dữ liệu chấm công',
      resolutionNote: null,
      handledBy: null,
      handledAt: null,
      createdAt: '2026-12-18T10:00:00Z',
    },
  ];
  const runs: RetentionRunRecord[] = [];

  return {
    listMyConsents: vi.fn(async () => consents),
    listAllConsents: vi.fn(async () => consents),
    acceptConsent: vi.fn(async (version, purpose = 'employment_and_operations') => ({
      id: 'consent-1',
      userId: 'user-staff-1',
      version,
      purpose,
      acceptedAt: '2026-12-18T11:00:00Z',
    })),
    listMyDataRequests: vi.fn(async () => []),
    listAllDataRequests: vi.fn(async () => requests),
    createDataRequest: vi.fn(async (kind, reason) => ({
      id: 'req-new-1',
      userId: 'user-staff-1',
      kind,
      status: 'pending' as const,
      reason,
      resolutionNote: null,
      handledBy: null,
      handledAt: null,
      createdAt: '2026-12-18T11:05:00Z',
    })),
    resolveDataRequest: vi.fn(async (id, status, resolutionNote) => ({
      ...requests[0]!,
      id,
      status,
      resolutionNote,
      handledBy: 'admin-1',
      handledAt: '2026-12-18T12:00:00Z',
    })),
    listRetentionRuns: vi.fn(async () => runs),
    runRetentionJob: vi.fn(async (dryRun, note) => ({
      id: 'run-1',
      ranAt: '2026-12-18T12:05:00Z',
      dryRun,
      anonymizedProfiles: 2,
      prunedIdempotencyKeys: 5,
      note: note ?? null,
    })),
    ...overrides,
  };
}

describe('P9 Privacy & Legal Compliance Pages', () => {
  it('allows employee to accept versioned consent and submit a data request', async () => {
    const client = makePrivacyClient();
    render(
      <PrivacyProvider client={client}>
        <PrivacyPage />
      </PrivacyProvider>,
    );

    await screen.findByText(/Đồng ý xử lý dữ liệu cá nhân/i);
    const checkbox = screen.getByRole('checkbox');
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận đồng ý/i }));

    await waitFor(() => {
      expect(client.acceptConsent).toHaveBeenCalledWith(
        CURRENT_CONSENT_VERSION,
        'employment_and_operations',
      );
    });
    expect(await screen.findByText(/Đã ghi nhận đồng ý phiên bản/i)).toBeInTheDocument();

    const kindSelect = screen.getByLabelText(/Loại yêu cầu/i);
    fireEvent.change(kindSelect, { target: { value: 'delete' } });
    fireEvent.change(screen.getByLabelText(/Nội dung \/ lý do chi tiết/i), {
      target: { value: 'Yêu cầu xóa số điện thoại cũ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Gửi yêu cầu dữ liệu/i }));

    await waitFor(() => {
      expect(client.createDataRequest).toHaveBeenCalledWith(
        'delete',
        'Yêu cầu xóa số điện thoại cũ',
      );
    });
    expect(await screen.findByText(/Đã gửi yêu cầu dữ liệu cá nhân/i)).toBeInTheDocument();
  });

  it('allows admin to resolve data requests and run retention dry-run job', async () => {
    const client = makePrivacyClient();
    render(
      <PrivacyProvider client={client}>
        <AdminPrivacyPage />
      </PrivacyProvider>,
    );

    const noteInput = await screen.findByLabelText(/Ghi chú xử lý req-11111111/i);
    fireEvent.change(noteInput, { target: { value: 'Đã cung cấp bản sao dữ liệu cho nhân viên' } });
    fireEvent.click(screen.getByRole('button', { name: /Hoàn tất/i }));

    await waitFor(() => {
      expect(client.resolveDataRequest).toHaveBeenCalledWith(
        'req-11111111',
        'completed',
        'Đã cung cấp bản sao dữ liệu cho nhân viên',
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /Chạy thử \(Dry-run\)/i }));
    await waitFor(() => {
      expect(client.runRetentionJob).toHaveBeenCalledWith(true, expect.any(String));
    });
    expect(await screen.findByText(/Dry-run: 2 hồ sơ đủ điều kiện ẩn danh/i)).toBeInTheDocument();
  });
});
