import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../auth/auth-context';
import type { AuthClient, AuthProfile } from '../../auth/types';
import { AttendanceProvider } from './attendance-context';
import type {
  AttendanceAlertRecord,
  AttendanceClient,
  AttendanceCorrectionRecord,
  AttendanceDayRecord,
  AttendancePunchRecord,
  BranchAttendanceConfig,
  DeviceRecord,
  SelfieConsentRecord,
} from './types';
import StaffAttendancePage from '../../pages/StaffAttendancePage';
import ManagerAttendancePage from '../../pages/ManagerAttendancePage';

function createAuthClientFor(profile: AuthProfile): AuthClient {
  return {
    getSession: async () => ({
      userId: profile.id,
    }),
    loadProfile: async () => profile,
    getMfaState: async () => ({
      currentLevel: 'aal2',
      verifiedTotpFactorId: 'f1',
    }),
    signInWithPassword: async () => ({ userId: profile.id, error: null }),
    signOut: async () => {},
    enrollTotp: async () => ({ factorId: 'f1', qrCode: '', secret: '' }),
    verifyTotp: async () => ({ error: null }),
    updatePassword: async () => ({ error: null }),
    onAuthStateChange: () => () => {},
  };
}

function createStubAttendanceClient(
  overrides: Partial<AttendanceClient> = {},
): AttendanceClient {
  const defaultBranch: BranchAttendanceConfig = {
    id: '11111111-1111-1111-1111-111111111111',
    name: 'Chi nhánh Quận 1',
    lat: 10.7769,
    lng: 106.7009,
    geofenceM: 100,
    selfieRequired: false,
  };

  return {
    getBranchConfig: vi.fn(async () => defaultBranch),
    listDevices: vi.fn(async (): Promise<DeviceRecord[]> => []),
    registerDevice: vi.fn(async ({ deviceId, deviceLabel }): Promise<DeviceRecord> => ({
      id: 'dev-row-1',
      userId: '00000000-0000-0000-0000-0000000000c1',
      branchId: defaultBranch.id,
      deviceId,
      deviceLabel: deviceLabel ?? null,
      status: 'active',
      requestedAt: '2026-05-10T01:00:00Z',
      approvedBy: null,
      approvedAt: '2026-05-10T01:00:00Z',
      note: null,
    })),
    reviewDeviceChange: vi.fn(async ({ deviceRowId, approve }): Promise<DeviceRecord> => ({
      id: deviceRowId,
      userId: '00000000-0000-0000-0000-0000000000c1',
      branchId: defaultBranch.id,
      deviceId: 'dev-new-01',
      deviceLabel: 'Android mới',
      status: approve ? 'active' : 'rejected',
      requestedAt: '2026-05-10T01:00:00Z',
      approvedBy: '00000000-0000-0000-0000-0000000000b1',
      approvedAt: '2026-05-10T02:00:00Z',
      note: null,
    })),
    punch: vi.fn(async () => ({
      accepted: true,
      rejectReason: null,
      punchId: 'punch-1',
      serverAt: '2026-05-10T01:05:00Z',
      workDate: '2026-05-10',
      distanceM: 15,
      alertIds: [],
    })),
    listPunches: vi.fn(async (): Promise<AttendancePunchRecord[]> => []),
    listAttendanceDays: vi.fn(async (): Promise<AttendanceDayRecord[]> => []),
    listCorrections: vi.fn(async (): Promise<AttendanceCorrectionRecord[]> => []),
    requestCorrection: vi.fn(async (input): Promise<AttendanceCorrectionRecord> => ({
      id: 'corr-1',
      userId: '00000000-0000-0000-0000-0000000000c1',
      branchId: defaultBranch.id,
      workDate: input.workDate,
      oldValues: { first_in_at: '2026-05-10T01:05:00Z', last_out_at: null },
      newValues: { first_in_at: input.newFirstInAt, last_out_at: input.newLastOutAt },
      reason: input.reason,
      status: 'pending',
      reviewedBy: null,
      reviewedAt: null,
      reviewNote: null,
      createdAt: '2026-05-10T10:00:00Z',
    })),
    reviewCorrection: vi.fn(async ({ correctionId, approve, note }): Promise<AttendanceCorrectionRecord> => ({
      id: correctionId,
      userId: '00000000-0000-0000-0000-0000000000c1',
      branchId: defaultBranch.id,
      workDate: '2026-05-10',
      oldValues: { first_in_at: '2026-05-10T01:05:00Z', last_out_at: null },
      newValues: {
        first_in_at: '2026-05-10T01:00:00Z',
        last_out_at: '2026-05-10T09:00:00Z',
      },
      reason: 'Quên bấm ra ca',
      status: approve ? 'approved' : 'rejected',
      reviewedBy: '00000000-0000-0000-0000-0000000000b1',
      reviewedAt: '2026-05-10T11:00:00Z',
      reviewNote: note ?? null,
      createdAt: '2026-05-10T10:00:00Z',
    })),
    listAlerts: vi.fn(async (): Promise<AttendanceAlertRecord[]> => []),
    resolveAlert: vi.fn(async ({ alertId, status, note }): Promise<AttendanceAlertRecord> => ({
      id: alertId,
      branchId: defaultBranch.id,
      userId: '00000000-0000-0000-0000-0000000000c1',
      kind: 'out_of_geofence',
      severity: 'warning',
      message: 'Cách quán 350m',
      metadata: { distance_m: 350 },
      status,
      resolvedBy: '00000000-0000-0000-0000-0000000000b1',
      resolvedAt: '2026-05-10T11:00:00Z',
      resolutionNote: note ?? null,
      createdAt: '2026-05-10T09:00:00Z',
    })),
    getSelfieConsent: vi.fn(async (): Promise<SelfieConsentRecord | null> => null),
    recordSelfieConsent: vi.fn(async (version) => ({
      id: 'consent-1',
      version,
      purpose: 'attendance_selfie',
      acceptedAt: '2026-05-10T01:00:00Z',
    })),
    uploadSelfie: vi.fn(
      async ({ branchId, userId }) => `${branchId}/${userId}/selfie-1.jpg`,
    ),
    ...overrides,
  };
}

const staffProfile: AuthProfile = {
  id: '00000000-0000-0000-0000-0000000000c1',
  branchId: '11111111-1111-1111-1111-111111111111',
  role: 'staff',
  fullName: 'Nguyễn Văn A',
  isActive: true,
};

const managerProfile: AuthProfile = {
  id: '00000000-0000-0000-0000-0000000000b1',
  branchId: '11111111-1111-1111-1111-111111111111',
  role: 'manager',
  fullName: 'Trần Quản Lý',
  isActive: true,
};

describe('StaffAttendancePage', () => {
  beforeEach(() => {
    window.localStorage.setItem('cafe_erp_attendance_device_id', 'dev-staff-01');
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (success: PositionCallback) => {
          success({
            coords: {
              latitude: 10.7769,
              longitude: 106.7009,
              accuracy: 10,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
              toJSON: () => ({}),
            },
            timestamp: Date.now(),
            toJSON: () => ({}),
          });
        },
      },
    });
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it('keeps selfie OFF by default and punches in using GPS + registered device', async () => {
    const punchSpy = vi.fn(async () => ({
      accepted: true,
      rejectReason: null,
      punchId: 'punch-1',
      serverAt: '2026-05-10T01:05:00Z',
      workDate: '2026-05-10',
      distanceM: 12,
      alertIds: [],
    }));
    const client = createStubAttendanceClient({
      listDevices: vi.fn(async (): Promise<DeviceRecord[]> => [
        {
          id: 'dev-row-1',
          userId: staffProfile.id,
          branchId: staffProfile.branchId!,
          deviceId: 'dev-staff-01',
          deviceLabel: 'iPhone',
          status: 'active',
          requestedAt: '2026-05-10T00:00:00Z',
          approvedBy: null,
          approvedAt: '2026-05-10T00:00:00Z',
          note: null,
        },
      ]),
      punch: punchSpy,
    });

    render(
      <MemoryRouter>
        <AuthProvider client={createAuthClientFor(staffProfile)}>
          <AttendanceProvider client={client} selfieFlagEnabled={false}>
            <StaffAttendancePage />
          </AttendanceProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    const punchBtn = await screen.findByRole('button', { name: /vào ca/i });
    expect(screen.queryByText(/đồng ý chụp ảnh chấm công/i)).not.toBeInTheDocument();

    fireEvent.click(punchBtn);

    await waitFor(() => {
      expect(punchSpy).toHaveBeenCalledWith({
        kind: 'in',
        lat: 10.7769,
        lng: 106.7009,
        deviceId: 'dev-staff-01',
        photoPath: null,
      });
    });
  });

  it('shows dedicated selfie consent screen when selfie is enabled and records consent to consents', async () => {
    let consent: SelfieConsentRecord | null = null;
    const recordConsentSpy = vi.fn(async (version: string) => {
      consent = {
        id: 'consent-1',
        version,
        purpose: 'attendance_selfie',
        acceptedAt: '2026-05-10T01:00:00Z',
      };
      return consent;
    });

    const client = createStubAttendanceClient({
      getBranchConfig: vi.fn(async () => ({
        id: staffProfile.branchId!,
        name: 'CN1',
        lat: 10.7769,
        lng: 106.7009,
        geofenceM: 100,
        selfieRequired: true,
      })),
      listDevices: vi.fn(async (): Promise<DeviceRecord[]> => [
        {
          id: 'dev-row-1',
          userId: staffProfile.id,
          branchId: staffProfile.branchId!,
          deviceId: 'dev-staff-01',
          deviceLabel: 'iPhone',
          status: 'active',
          requestedAt: '2026-05-10T00:00:00Z',
          approvedBy: null,
          approvedAt: '2026-05-10T00:00:00Z',
          note: null,
        },
      ]),
      getSelfieConsent: vi.fn(async () => consent),
      recordSelfieConsent: recordConsentSpy,
    });

    render(
      <MemoryRouter>
        <AuthProvider client={createAuthClientFor(staffProfile)}>
          <AttendanceProvider client={client} selfieFlagEnabled={true}>
            <StaffAttendancePage />
          </AttendanceProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/đồng ý chụp ảnh chấm công/i),
    ).toBeInTheDocument();

    const checkbox = screen.getByRole('checkbox');
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole('button', { name: /tôi đồng ý/i }));

    await waitFor(() => {
      expect(recordConsentSpy).toHaveBeenCalledWith('v1');
    });
    expect(
      await screen.findByLabelText(/ảnh selfie chấm công/i),
    ).toBeInTheDocument();
  });

  it('lets staff submit an attendance correction request with reason', async () => {
    const requestCorrectionSpy = vi.fn(async (input) => ({
      id: 'corr-1',
      userId: staffProfile.id,
      branchId: staffProfile.branchId!,
      workDate: input.workDate,
      oldValues: { first_in_at: '2026-05-10T01:00:00Z', last_out_at: null },
      newValues: { first_in_at: input.newFirstInAt, last_out_at: input.newLastOutAt },
      reason: input.reason,
      status: 'pending' as const,
      reviewedBy: null,
      reviewedAt: null,
      reviewNote: null,
      createdAt: '2026-05-10T10:00:00Z',
    }));

    const client = createStubAttendanceClient({
      requestCorrection: requestCorrectionSpy,
    });

    render(
      <MemoryRouter>
        <AuthProvider client={createAuthClientFor(staffProfile)}>
          <AttendanceProvider client={client}>
            <StaffAttendancePage />
          </AttendanceProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    const reasonInput = await screen.findByLabelText(/lý do sửa công/i);
    fireEvent.change(reasonInput, { target: { value: 'Quên bấm ra ca lúc đóng cửa' } });
    fireEvent.click(screen.getByRole('button', { name: /gửi đề xuất sửa công/i }));

    await waitFor(() => {
      expect(requestCorrectionSpy).toHaveBeenCalledTimes(1);
    });
  });
});

describe('ManagerAttendancePage', () => {
  it('renders branch alerts, pending device changes, and corrections and allows resolving/approving', async () => {
    const resolveAlertSpy = vi.fn(async ({ alertId, status, note }) => ({
      id: alertId,
      branchId: managerProfile.branchId!,
      userId: staffProfile.id,
      kind: 'out_of_geofence' as const,
      severity: 'warning' as const,
      message: 'Vị trí chấm công cách quán 350m',
      metadata: { distance_m: 350 },
      status,
      resolvedBy: managerProfile.id,
      resolvedAt: '2026-05-10T12:00:00Z',
      resolutionNote: note ?? null,
      createdAt: '2026-05-10T09:00:00Z',
    }));
    const reviewCorrectionSpy = vi.fn(async ({ correctionId, approve }) => ({
      id: correctionId,
      userId: staffProfile.id,
      branchId: managerProfile.branchId!,
      workDate: '2026-05-10',
      oldValues: { first_in_at: '2026-05-10T01:05:00Z', last_out_at: null },
      newValues: {
        first_in_at: '2026-05-10T01:00:00Z',
        last_out_at: '2026-05-10T09:00:00Z',
      },
      reason: 'Quên bấm ra ca',
      status: approve ? ('approved' as const) : ('rejected' as const),
      reviewedBy: managerProfile.id,
      reviewedAt: '2026-05-10T12:00:00Z',
      reviewNote: null,
      createdAt: '2026-05-10T10:00:00Z',
    }));
    const reviewDeviceSpy = vi.fn(async ({ deviceRowId, approve }) => ({
      id: deviceRowId,
      userId: staffProfile.id,
      branchId: managerProfile.branchId!,
      deviceId: 'dev-new-phone',
      deviceLabel: 'Android mới',
      status: approve ? ('active' as const) : ('rejected' as const),
      requestedAt: '2026-05-10T08:00:00Z',
      approvedBy: managerProfile.id,
      approvedAt: '2026-05-10T12:00:00Z',
      note: null,
    }));

    const client = createStubAttendanceClient({
      listAlerts: vi.fn(async (): Promise<AttendanceAlertRecord[]> => [
        {
          id: 'alert-1',
          branchId: managerProfile.branchId!,
          userId: staffProfile.id,
          kind: 'out_of_geofence',
          severity: 'warning',
          message: 'Vị trí chấm công cách quán 350m',
          metadata: { distance_m: 350 },
          status: 'open',
          resolvedBy: null,
          resolvedAt: null,
          resolutionNote: null,
          createdAt: '2026-05-10T09:00:00Z',
        },
      ]),
      listCorrections: vi.fn(async (): Promise<AttendanceCorrectionRecord[]> => [
        {
          id: 'corr-1',
          userId: staffProfile.id,
          branchId: managerProfile.branchId!,
          workDate: '2026-05-10',
          oldValues: { first_in_at: '2026-05-10T01:05:00Z', last_out_at: null },
          newValues: {
            first_in_at: '2026-05-10T01:00:00Z',
            last_out_at: '2026-05-10T09:00:00Z',
          },
          reason: 'Quên bấm ra ca',
          status: 'pending',
          reviewedBy: null,
          reviewedAt: null,
          reviewNote: null,
          createdAt: '2026-05-10T10:00:00Z',
        },
      ]),
      listDevices: vi.fn(async (): Promise<DeviceRecord[]> => [
        {
          id: 'dev-pending-1',
          userId: staffProfile.id,
          branchId: managerProfile.branchId!,
          deviceId: 'dev-new-phone',
          deviceLabel: 'Android mới',
          status: 'pending',
          requestedAt: '2026-05-10T08:00:00Z',
          approvedBy: null,
          approvedAt: null,
          note: null,
        },
      ]),
      resolveAlert: resolveAlertSpy,
      reviewCorrection: reviewCorrectionSpy,
      reviewDeviceChange: reviewDeviceSpy,
    });

    render(
      <MemoryRouter>
        <AuthProvider client={createAuthClientFor(managerProfile)}>
          <AttendanceProvider client={client}>
            <ManagerAttendancePage />
          </AttendanceProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/vị trí chấm công cách quán 350m/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/quên bấm ra ca/i)).toBeInTheDocument();
    expect(screen.getByText(/android mới/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /đánh dấu đã xử lý/i }));
    await waitFor(() => {
      expect(resolveAlertSpy).toHaveBeenCalledWith(
        expect.objectContaining({ alertId: 'alert-1', status: 'resolved' }),
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /duyệt sửa công/i }));
    await waitFor(() => {
      expect(reviewCorrectionSpy).toHaveBeenCalledWith(
        expect.objectContaining({ correctionId: 'corr-1', approve: true }),
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /duyệt thiết bị/i }));
    await waitFor(() => {
      expect(reviewDeviceSpy).toHaveBeenCalledWith(
        expect.objectContaining({ deviceRowId: 'dev-pending-1', approve: true }),
      );
    });
  });
});
