'use client';

import { z } from 'zod';
import { needsAuthenticatorVerification } from '@/data/auth/mfa';
import { createClient } from '@/data/supabase/client';
import type { UserProfile } from '@/types/database';
import { getCrmCustomers, getCrmFollowUpPage, getCrmProfile } from '@/data/crm/queries';
import { CRM_PAGE_SIZE } from '@/lib/crm-view';
import { hasPermission, isStaff, PERMISSIONS } from '@/lib/permissions';

const pageSchema = z.number().int().min(1).max(100_000);
const searchSchema = z.string().trim().max(100);

async function crmReader(profile: UserProfile) {
  if (!isStaff(profile) || !hasPermission(profile, PERMISSIONS.adminAccess)
    || !hasPermission(profile, PERMISSIONS.crmRead)) throw new Error('CRM access is required.');

  const supabase = createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || user.id !== profile.id || await needsAuthenticatorVerification(supabase.auth, user)) {
    throw new Error('Your admin session has changed.');
  }
  return supabase;
}

export async function getAdminCrmCustomers(profile: UserProfile, search: string, page: number) {
  const supabase = await crmReader(profile);
  const result = await getCrmCustomers(supabase, searchSchema.parse(search), (pageSchema.parse(page) - 1) * CRM_PAGE_SIZE);
  if (result.error) throw new Error('Customers could not be loaded.');
  return result.data ?? [];
}

export async function getAdminCrmFollowUps(profile: UserProfile, input: unknown) {
  const supabase = await crmReader(profile);
  const filters = z.object({
    status: z.enum(['open', 'completed']),
    mine: z.boolean(),
    due: z.enum(['any', 'overdue', 'today', 'upcoming']),
    search: searchSchema,
    page: pageSchema,
  }).parse(input);
  const result = await getCrmFollowUpPage(supabase, { ...filters, offset: (filters.page - 1) * CRM_PAGE_SIZE });
  if (result.error) throw new Error('Follow-ups could not be loaded.');
  return result.data ?? [];
}

export async function getAdminCrmFollowUpCount(profile: UserProfile) {
  const supabase = await crmReader(profile);
  let query = supabase.from('crm_follow_ups').select('id', { count: 'exact', head: true }).eq('status', 'open');
  if (!profile.is_full_access) {
    query = profile.branch_id
      ? query.or(`assignee_id.eq.${profile.id},branch_id.eq.${profile.branch_id}`)
      : query.eq('assignee_id', profile.id);
  }
  const { count, error } = await query;
  if (error) throw new Error('The open follow-up count could not be loaded.');
  return count ?? 0;
}

export async function getAdminCrmCustomer(profile: UserProfile, customerId: string) {
  const supabase = await crmReader(profile);
  const result = await getCrmProfile(supabase, z.uuid().parse(customerId), hasPermission(profile, PERMISSIONS.crmManage), hasPermission(profile, PERMISSIONS.crmFollowUpsCreate));
  if (!result.customer && result.error) throw new Error('Customer profile could not be loaded.');
  return { ...result, error: Boolean(result.error) };
}
