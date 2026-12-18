import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../auth/auth-context';
import type { AuthClient, AuthProfile } from '../../auth/types';
import { SchedulingProvider } from './scheduling-context';
import { addDaysToDateKey, getMondayDateKey } from './schedule-rules';
import type {
  BranchCoworker,
  LeaveRequestRecord,
  SchedulingClient,
  SchedulingRealtimeEvent,
  ShiftRecord,
  ShiftSwapRecord,
  ShiftTemplateRecord,
} from './types';
import ManagerSchedulePage from '../../pages/ManagerSchedulePage';
import StaffShiftsPage from '../../pages/StaffShiftsPage';

afterEach(() => {
  cleanup();
});

const BRANCH_ID = '11111111-1111-1111-1111-111111111111';
const MANAGER_PROFILE: AuthProfile = {
  id: '00000000-0000-0000-0000-0000000000b1',
  branchId: BRANCH_ID,
  role: 'manager',
  fullName: 'Quản lý CN1',
  isActive: true,
};
const STAFF_PROFILE: AuthProfile = {
  id: '00000000-0000-0000-0000-0000000000c1',
  branchId: BRANCH_ID,
  role: 'staff',
  fullName: 'Nhân viên An',
  isActive: true,
};

const STAFF_AN_ID = STAFF_PROFILE.id;
const STAFF_BINH_ID = '00000000-0000-0000-0000-0000000000c2';

const COWORKERS: BranchCoworker[] = [
  { id: STAFF_AN_ID, fullName: 'Nhân viên An', role: 'staff' },
  { id: STAFF_BINH_ID, fullName: 'Nhân viên Bình', role: 'staff' },
];

function createAuthClientFor(profile: AuthProfile): AuthClient {
  return {
    getSession: async () => ({ userId: profile.id }),
    loadProfile: async () => profile,
    getMfaState: async () => ({ currentLevel: 'aal2', verifiedTotpFactorId: 'f1' }),
    signInWithPassword: async () => ({ userId: profile.id, error: null }),
    signOut: async () => {},
    enrollTotp: async () => ({ factorId: 'f1', qrCode: '', secret: '' }),
    verifyTotp: async () => ({ error: null }),
    updatePassword: async () => ({ error: null }),
    onAuthStateChange: () => () => {},
  };
}

function makeStubClient(overrides: Partial<SchedulingClient> = {}): {
  client: SchedulingClient;
  emitRealtime: (ev: SchedulingRealtimeEvent) => void;
} {
  let listener: ((ev: SchedulingRealtimeEvent) => void) | null = null;
  const mon = getMondayDateKey(Date.now());
  const tue = addDaysToDateKey(mon, 1);

  const defaultTemplates: ShiftTemplateRecord[] = [
    {
      id: 'tpl-1',
      branchId: BRANCH_ID,
      name: 'Ca sáng',
      startTime: '07:00',
      endTime: '15:00',
      roleLabel: 'Pha chế',
      isActive: true,
    },
  ];

  const shift1: ShiftRecord = {
    id: 'sh-1',
    branchId: BRANCH_ID,
    userId: STAFF_AN_ID,
    templateId: null,
    startAt: `${mon}T15:00:00+07:00`,
    endAt: `${mon}T23:00:00+07:00`,
    status: 'published',
    roleLabel: 'Pha chế',
    note: null,
    publishedAt: `${mon}T00:00:00+07:00`,
    lastChangeReason: null,
  };
  const shift2: ShiftRecord = {
    id: 'sh-2',
    branchId: BRANCH_ID,
    userId: STAFF_AN_ID,
    templateId: 'tpl-1',
    startAt: `${tue}T07:00:00+07:00`,
    endAt: `${tue}T15:00:00+07:00`,
    status: 'draft',
    roleLabel: 'Pha chế',
    note: null,
    publishedAt: null,
    lastChangeReason: null,
  };
  const shift3: ShiftRecord = {
    id: 'sh-3',
    branchId: BRANCH_ID,
    userId: STAFF_BINH_ID,
    templateId: 'tpl-1',
    startAt: `${mon}T07:00:00+07:00`,
    endAt: `${mon}T15:00:00+07:00`,
    status: 'published',
    roleLabel: 'Phục vụ',
    note: null,
    publishedAt: `${mon}T00:00:00+07:00`,
    lastChangeReason: null,
  };
  const defaultShifts: ShiftRecord[] = [shift1, shift2, shift3];

  const leave1: LeaveRequestRecord = {
    id: 'lv-1',
    userId: STAFF_AN_ID,
    branchId: BRANCH_ID,
    kind: 'annual',
    startAt: `${tue}T00:00:00+07:00`,
    endAt: `${tue}T23:59:00+07:00`,
    reason: 'Nghỉ việc gia đình',
    status: 'pending',
    reviewNote: null,
    createdAt: `${mon}T01:00:00+07:00`,
  };
  const defaultLeaves: LeaveRequestRecord[] = [leave1];

  const swap1: ShiftSwapRecord = {
    id: 'sw-1',
    branchId: BRANCH_ID,
    requesterId: STAFF_AN_ID,
    requesterShiftId: 'sh-1',
    targetUserId: STAFF_BINH_ID,
    targetShiftId: 'sh-3',
    reason: 'Đổi ca sáng lấy ca chiều',
    status: 'pending',
    reviewNote: null,
    createdAt: `${mon}T02:00:00+07:00`,
  };
  const defaultSwaps: ShiftSwapRecord[] = [swap1];

  const client: SchedulingClient = {
    listCoworkers: vi.fn(async () => COWORKERS),
    getWorkingTimeLegalParam: vi.fn(async () => ({
      effectiveFrom: '2026-01-01',
      needsVerification: true,
      value: {
        min_rest_between_shifts_hours: 12,
        max_hours_per_day: 8,
        max_total_hours_per_day: 12,
        max_hours_per_week: 48,
        max_ot_hours_per_month: 40,
        min_weekly_rest_hours: 24,
      },
    })),
    listTemplates: vi.fn(async () => defaultTemplates),
    createTemplate: vi.fn(async (input) => ({
      id: 'tpl-new',
      branchId: input.branchId,
      name: input.name,
      startTime: input.startTime,
      endTime: input.endTime,
      roleLabel: input.roleLabel ?? null,
      isActive: true,
    })),
    deleteTemplate: vi.fn(async () => {}),
    listShifts: vi.fn(async (): Promise<ShiftRecord[]> => defaultShifts),
    saveShift: vi.fn(async (input): Promise<ShiftRecord> => ({
      id: input.shiftId ?? 'sh-new',
      branchId: input.branchId,
      userId: input.userId,
      templateId: input.templateId ?? null,
      startAt: input.startAt,
      endAt: input.endAt,
      status: input.shiftId === 'sh-1' ? 'published' : 'draft',
      roleLabel: input.roleLabel ?? null,
      note: input.note ?? null,
      publishedAt: null,
      lastChangeReason: input.changeReason ?? null,
    })),
    cancelShift: vi.fn(async (id, reason): Promise<ShiftRecord> => ({
      ...shift1,
      id,
      status: 'cancelled',
      lastChangeReason: reason,
    })),
    deleteDraftShift: vi.fn(async () => {}),
    publishWeek: vi.fn(async () => 1),
    copyPreviousWeek: vi.fn(async () => 3),
    listAvailability: vi.fn(async () => []),
    saveAvailability: vi.fn(async (input) => ({
      id: 'av-1',
      ...input,
      note: input.note ?? null,
    })),
    deleteAvailability: vi.fn(async () => {}),
    listLeaveRequests: vi.fn(async (): Promise<LeaveRequestRecord[]> => defaultLeaves),
    requestLeave: vi.fn(async (input): Promise<LeaveRequestRecord> => ({
      id: 'lv-new',
      userId: STAFF_PROFILE.id,
      branchId: BRANCH_ID,
      kind: input.kind,
      startAt: input.startAt,
      endAt: input.endAt,
      reason: input.reason,
      status: 'pending',
      reviewNote: null,
      createdAt: new Date().toISOString(),
    })),
    cancelLeaveRequest: vi.fn(
      async (id): Promise<LeaveRequestRecord> => ({ ...leave1, id, status: 'cancelled' }),
    ),
    reviewLeaveRequest: vi.fn(
      async (id, approved, reviewNote): Promise<LeaveRequestRecord> => ({
        ...leave1,
        id,
        status: approved ? 'approved' : 'rejected',
        reviewNote: reviewNote ?? null,
      }),
    ),
    listShiftSwaps: vi.fn(async (): Promise<ShiftSwapRecord[]> => defaultSwaps),
    requestShiftSwap: vi.fn(async (input): Promise<ShiftSwapRecord> => ({
      id: 'sw-new',
      branchId: BRANCH_ID,
      requesterId: STAFF_PROFILE.id,
      requesterShiftId: input.requesterShiftId,
      targetUserId: input.targetUserId,
      targetShiftId: input.targetShiftId ?? null,
      reason: input.reason,
      status: 'pending',
      reviewNote: null,
      createdAt: new Date().toISOString(),
    })),
    cancelShiftSwap: vi.fn(
      async (id): Promise<ShiftSwapRecord> => ({ ...swap1, id, status: 'cancelled' }),
    ),
    reviewShiftSwap: vi.fn(
      async (id, approved, reviewNote): Promise<ShiftSwapRecord> => ({
        ...swap1,
        id,
        status: approved ? 'approved' : 'rejected',
        reviewNote: reviewNote ?? null,
      }),
    ),
    subscribeChanges: vi.fn((_branchId, cb) => {
      listener = cb;
      return () => {
        listener = null;
      };
    }),
    ...overrides,
  };

  return {
    client,
    emitRealtime: (ev) => listener?.(ev),
  };
}

describe('ManagerSchedulePage', () => {
  it('renders weekly grid, shows compliance soft warning, copies previous week and publishes week', async () => {
    const { client } = makeStubClient();
    render(
      <MemoryRouter>
        <AuthProvider client={createAuthClientFor(MANAGER_PROFILE)}>
          <SchedulingProvider client={client}>
            <ManagerSchedulePage />
          </SchedulingProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('Nhân viên An').length).toBeGreaterThan(0);
    });

    // Hiển thị cảnh báo mềm (nghỉ giữa ca 8h < 12h)
    expect(screen.getByText(/Nghỉ giữa ca chỉ 8h/i)).toBeTruthy();

    // Sao chép tuần trước & Công bố tuần
    fireEvent.click(screen.getByRole('button', { name: /Sao chép tuần trước/i }));
    await waitFor(() => {
      expect(client.copyPreviousWeek).toHaveBeenCalledTimes(1);
    });

    fireEvent.click(screen.getByRole('button', { name: /Công bố tuần/i }));
    await waitFor(() => {
      expect(client.publishWeek).toHaveBeenCalledTimes(1);
    });
  });

  it('requires a reason before modifying a published shift and approves leave/swap', async () => {
    const { client } = makeStubClient();
    render(
      <MemoryRouter>
        <AuthProvider client={createAuthClientFor(MANAGER_PROFILE)}>
          <SchedulingProvider client={client}>
            <ManagerSchedulePage />
          </SchedulingProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText(/15:00–23:00/).length).toBeGreaterThan(0);
    });

    // Chọn ca published sh-1 để sửa
    const shiftBtn = screen.getAllByRole('button', { name: /15:00–23:00/ })[0];
    expect(shiftBtn).toBeTruthy();
    fireEvent.click(shiftBtn!);
    const saveBtn = await screen.findByRole('button', { name: /Lưu ca/i });

    // Không nhập lý do -> bị chặn ở form
    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(screen.getByText(/bắt buộc lý do/i)).toBeTruthy();
    });
    expect(client.saveShift).not.toHaveBeenCalled();

    // Nhập lý do -> lưu thành công với changeReason
    fireEvent.change(screen.getByLabelText(/Lý do thay đổi sau công bố/i), {
      target: { value: 'Đổi theo lịch khách đoàn' },
    });
    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(client.saveShift).toHaveBeenCalledWith(
        expect.objectContaining({
          shiftId: 'sh-1',
          changeReason: 'Đổi theo lịch khách đoàn',
        }),
      );
    });

    // Duyệt đơn nghỉ phép & duyệt đổi ca 2 chiều
    const approveLeaveBtn = screen.getAllByRole('button', { name: /Duyệt nghỉ/i })[0];
    fireEvent.click(approveLeaveBtn!);
    await waitFor(() => {
      expect(client.reviewLeaveRequest).toHaveBeenCalledWith('lv-1', true, undefined);
    });

    const approveSwapBtn = screen.getAllByRole('button', { name: /Duyệt đổi ca/i })[0];
    fireEvent.click(approveSwapBtn!);
    await waitFor(() => {
      expect(client.reviewShiftSwap).toHaveBeenCalledWith('sw-1', true, undefined);
    });
  });

  it('moves a draft shift via desktop drag-and-drop', async () => {
    const { client } = makeStubClient();
    render(
      <MemoryRouter>
        <AuthProvider client={createAuthClientFor(MANAGER_PROFILE)}>
          <SchedulingProvider client={client}>
            <ManagerSchedulePage />
          </SchedulingProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    const draftButtons = await screen.findAllByRole('button', { name: /07:00–15:00/ });
    const draggableDraft = draftButtons.find((b) => b.getAttribute('draggable') === 'true');
    expect(draggableDraft).toBeTruthy();

    fireEvent.dragStart(draggableDraft!);
    const cells = document.querySelectorAll('td[class*="border-l"]');
    const targetCell = cells[3];
    expect(targetCell).toBeTruthy();
    // Thả sang ô thứ 4 (ngày khác của nhân viên đầu tiên)
    fireEvent.dragOver(targetCell!);
    fireEvent.drop(targetCell!);

    await waitFor(() => {
      expect(client.saveShift).toHaveBeenCalledWith(
        expect.objectContaining({
          shiftId: 'sh-2',
        }),
      );
    });
  });
});

describe('StaffShiftsPage', () => {
  it('shows own & branch schedule read-only, submits leave & two-way swap, and shows Realtime updates', async () => {
    const { client, emitRealtime } = makeStubClient();
    render(
      <MemoryRouter>
        <AuthProvider client={createAuthClientFor(STAFF_PROFILE)}>
          <SchedulingProvider client={client}>
            <StaffShiftsPage />
          </SchedulingProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: /Ca của tôi/i })).toBeTruthy();
    });

    // Không có nút sửa/công bố lịch của manager
    expect(screen.queryByRole('button', { name: /Công bố tuần/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Lưu ca/i })).toBeNull();

    // Chuyển sang xem lịch chi nhánh -> thấy đồng nghiệp Nhân viên Bình
    fireEvent.click(screen.getByRole('button', { name: /Lịch chi nhánh/i }));
    await waitFor(() => {
      expect(screen.getAllByText(/Nhân viên Bình/i).length).toBeGreaterThan(0);
    });

    // Gửi đơn xin nghỉ
    fireEvent.change(screen.getByLabelText(/Lý do xin nghỉ/i), {
      target: { value: 'Khám sức khỏe định kỳ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Gửi đơn xin nghỉ/i }));
    await waitFor(() => {
      expect(client.requestLeave).toHaveBeenCalledWith(
        expect.objectContaining({ reason: 'Khám sức khỏe định kỳ' }),
      );
    });

    // Gửi yêu cầu đổi ca 2 chiều (chọn ca mình + đồng nghiệp + ca đồng nghiệp)
    fireEvent.change(screen.getByLabelText(/Ca muốn đổi/i), { target: { value: 'sh-1' } });
    fireEvent.change(screen.getByLabelText(/Đồng nghiệp/i), {
      target: { value: STAFF_BINH_ID },
    });
    fireEvent.change(screen.getByLabelText(/Ca đổi lại/i), { target: { value: 'sh-3' } });
    fireEvent.change(screen.getByLabelText(/Lý do đổi ca/i), {
      target: { value: 'Trùng lịch học buổi chiều' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Gửi yêu cầu đổi ca/i }));
    await waitFor(() => {
      expect(client.requestShiftSwap).toHaveBeenCalledWith({
        requesterShiftId: 'sh-1',
        targetUserId: STAFF_BINH_ID,
        targetShiftId: 'sh-3',
        reason: 'Trùng lịch học buổi chiều',
      });
    });

    // Realtime thông báo khi manager duyệt đổi ca
    emitRealtime({
      table: 'shift_swaps',
      eventType: 'UPDATE',
      summary: 'Yêu cầu đổi ca vừa được cập nhật.',
    });
    await waitFor(() => {
      expect(screen.getByText(/Yêu cầu đổi ca vừa được cập nhật/i)).toBeTruthy();
    });
  });
});
