import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { loadLiveEnvFiles } from './live-env.mjs';

export function randomPassword() {
  const rand = crypto.randomBytes(8).toString('hex');
  return `E2e!Pass#${rand}9a`;
}

export function createAdminClient() {
  const { resolved } = loadLiveEnvFiles();
  if (!resolved.supabaseUrl || !resolved.serviceRoleKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  }
  return createClient(resolved.supabaseUrl, resolved.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function createAnonClient() {
  const { resolved } = loadLiveEnvFiles();
  if (!resolved.supabaseUrl || !resolved.anonKey) {
    throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY');
  }
  return createClient(resolved.supabaseUrl, resolved.anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function provisionE2eFixtures() {
  const admin = createAdminClient();
  const suffix = crypto.randomBytes(3).toString('hex');

  const { data: b1, error: b1Err } = await admin
    .from('branches')
    .insert({
      name: `e2e_branch1_${suffix}`,
      address: 'e2e_123 Nguyen Hue, Q1',
      lat: 10.776889,
      lng: 106.700806,
      geofence_m: 150,
    })
    .select('*')
    .single();
  if (b1Err) throw new Error(`Create branch1 failed: ${b1Err.message}`);

  const { data: b2, error: b2Err } = await admin
    .from('branches')
    .insert({
      name: `e2e_branch2_${suffix}`,
      address: 'e2e_456 Le Loi, Q1',
      lat: 10.7725,
      lng: 106.698,
      geofence_m: 150,
    })
    .select('*')
    .single();
  if (b2Err) throw new Error(`Create branch2 failed: ${b2Err.message}`);

  const specs = [
    { key: 'admin', role: 'admin', branchId: b1.id, email: `e2e_admin_${suffix}@example.test`, fullName: `e2e_Admin_${suffix}`, isActive: true },
    { key: 'manager', role: 'manager', branchId: b1.id, email: `e2e_manager_${suffix}@example.test`, fullName: `e2e_Manager_${suffix}`, isActive: true },
    { key: 'staff', role: 'staff', branchId: b1.id, email: `e2e_staff_${suffix}@example.test`, fullName: `e2e_Staff1_${suffix}`, isActive: true },
    { key: 'staff2', role: 'staff', branchId: b2.id, email: `e2e_staff2_${suffix}@example.test`, fullName: `e2e_Staff2_${suffix}`, isActive: true },
    { key: 'inactive', role: 'staff', branchId: b1.id, email: `e2e_inactive_${suffix}@example.test`, fullName: `e2e_Inactive_${suffix}`, isActive: false },
  ];

  const users = {};
  for (const spec of specs) {
    const password = randomPassword();
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: spec.email,
      password,
      email_confirm: true,
    });
    if (createErr || !created.user) {
      throw new Error(`createUser ${spec.key} failed: ${createErr?.message}`);
    }

    const { error: profErr } = await admin.from('profiles').insert({
      id: created.user.id,
      branch_id: spec.branchId,
      role: spec.role,
      full_name: spec.fullName,
      is_active: spec.isActive,
    });
    if (profErr) {
      throw new Error(`insert profile ${spec.key} failed: ${profErr.message}`);
    }

    users[spec.key] = {
      id: created.user.id,
      email: spec.email,
      password,
      role: spec.role,
      branchId: spec.branchId,
      fullName: spec.fullName,
      isActive: spec.isActive,
    };
  }

  return { suffix, branch1: b1, branch2: b2, users };
}
