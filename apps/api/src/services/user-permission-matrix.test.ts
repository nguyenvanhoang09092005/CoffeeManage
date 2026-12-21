import { describe, expect, it } from 'vitest';
import type { AuthActor } from './admin-users.js';
import {
  assertActionAllowed,
  assertCreateUserPayloadInScope,
  assertUpdateUserPayloadInScope,
  getBulkImportLimit,
} from './user-permission-matrix.js';

const BRANCH_1 = '11111111-1111-1111-1111-111111111111';
const BRANCH_2 = '22222222-2222-2222-2222-222222222222';

const admin: AuthActor = {
  id: 'a1',
  role: 'admin',
  branchId: BRANCH_1,
  isActive: true,
  aal: 'aal2',
  passwordAuthAt: 1,
};

const manager: AuthActor = {
  id: 'm1',
  role: 'manager',
  branchId: BRANCH_1,
  isActive: true,
  aal: 'aal2',
  passwordAuthAt: 1,
};

const staff: AuthActor = {
  id: 's1',
  role: 'staff',
  branchId: BRANCH_1,
  isActive: true,
  aal: 'aal1',
  passwordAuthAt: 1,
};

describe('User Permission Matrix (G1)', () => {
  it('allows admin all user actions without role/field restrictions and 2000 CSV rows', () => {
    expect(() =>
      assertCreateUserPayloadInScope(admin, {
        email: 'a@b.vn',
        full_name: 'Admin 2',
        role: 'admin',
        branch_id: BRANCH_2,
        cccd: '079099012345',
        contract: { contract_type: 'full_time', pay_type: 'monthly', base_rate_vnd: 10000000 },
        activate_immediately: true,
      }),
    ).not.toThrow();
    expect(getBulkImportLimit('admin')).toBe(2000);
  });

  it('rejects manager creating manager/admin, other branch, or sending salary/CCCD/password with 403', () => {
    expect(() =>
      assertCreateUserPayloadInScope(manager, {
        email: 'ok@b.vn',
        full_name: 'Staff Ok',
        role: 'staff',
        branch_id: BRANCH_1,
      }),
    ).not.toThrow();

    expect(() =>
      assertCreateUserPayloadInScope(manager, {
        email: 'bad@b.vn',
        full_name: 'Bad Role',
        role: 'manager',
        branch_id: BRANCH_1,
      }),
    ).toThrow(/staff/i);

    expect(() =>
      assertCreateUserPayloadInScope(manager, {
        email: 'bad2@b.vn',
        full_name: 'Other Branch',
        role: 'staff',
        branch_id: BRANCH_2,
      }),
    ).toThrow(/chi nhánh/i);

    expect(() =>
      assertCreateUserPayloadInScope(manager, {
        email: 'bad3@b.vn',
        full_name: 'Has CCCD',
        role: 'staff',
        branch_id: BRANCH_1,
        cccd: '079099012345',
      }),
    ).toThrow(/cccd/i);

    expect(() =>
      assertCreateUserPayloadInScope(manager, {
        email: 'bad4@b.vn',
        full_name: 'Has Contract',
        role: 'staff',
        branch_id: BRANCH_1,
        contract: { pay_type: 'hourly', base_rate_vnd: 30000 },
      }),
    ).toThrow(/contract/i);

    expect(getBulkImportLimit('manager')).toBe(20);
  });

  it('blocks manager from lock/delete/reset_mfa/offboard and blocks staff from all actions', () => {
    for (const forbidden of ['lock_user', 'soft_delete_user', 'reset_mfa', 'offboard_user', 'approve_user'] as const) {
      expect(() => assertActionAllowed(manager, forbidden)).toThrow();
    }
    expect(() => assertActionAllowed(staff, 'create_user')).toThrow();
    expect(() => assertActionAllowed(staff, 'list_users')).toThrow();

    expect(() =>
      assertUpdateUserPayloadInScope(
        manager,
        { role: 'manager' },
        { id: 'u1', role: 'staff', branch_id: BRANCH_1 },
      ),
    ).toThrow(/role/i);

    expect(() =>
      assertUpdateUserPayloadInScope(
        manager,
        { full_name: 'Renamed' },
        { id: 'u2', role: 'staff', branch_id: BRANCH_2 },
      ),
    ).toThrow(/chi nhánh/i);
  });
});

it('manager assigns only fixed staff positions inside own branch',()=>{
 const actor={id:'manager',role:'manager' as const,branchId:'branch',isActive:true,aal:'aal2',passwordAuthAt:null};
 expect(()=>assertUpdateUserPayloadInScope(actor,{permission_template:'cashier'},{id:'staff',role:'staff',branch_id:'branch'})).not.toThrow();
 expect(()=>assertUpdateUserPayloadInScope(actor,{permission_template:'custom'},{id:'staff',role:'staff',branch_id:'branch'})).toThrow();
 expect(()=>assertUpdateUserPayloadInScope(actor,{permission_template:'barista'},{id:'staff',role:'staff',branch_id:'foreign'})).toThrow();
});
