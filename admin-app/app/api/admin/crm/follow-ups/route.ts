import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getCrmLatestBranch } from '@/data/crm/queries';
import { getAuthContext } from '@/data/auth/guards';
import { toUserFriendlyError } from '@/data/supabase/user-friendly-errors';
import { hasPermission, isStaff, PERMISSIONS } from '@/lib/permissions';

const followUp = z.object({
  customerId: z.uuid(),
  assignment: z.string(),
  dueOn: z.iso.date(),
  nextAction: z.string().trim().min(1).max(300),
});
const assignment = z.tuple([z.uuid(), z.uuid()]);

export async function POST(request: Request) {
  const context = await getAuthContext();
  if (!context || !isStaff(context.profile) || !hasPermission(context.profile, PERMISSIONS.crmRead)
    || !hasPermission(context.profile, PERMISSIONS.crmFollowUpsCreate)) {
    return Response.json({ error: true, message: 'You do not have permission to create follow-ups.' }, { status: 403 });
  }

  const payload = request.headers.get('content-type')?.split(';')[0] === 'application/json'
    ? await request.json().catch(() => null) : null;
  const parsed = followUp.safeParse(payload);
  const selection = assignment.safeParse(parsed.data?.assignment.split(':'));
  if (!parsed.success || !selection.success) {
    return Response.json({ error: true, message: 'Choose a staff member and due date, and describe the next action.' }, { status: 400 });
  }

  const [branchId, assigneeId] = selection.data;
  const { customerId, dueOn, nextAction } = parsed.data;
  const latest = await getCrmLatestBranch(context.supabase, customerId);
  if (latest.error) {
    return Response.json({ error: true, message: 'Could not verify the customer’s latest branch. Please retry.' }, { status: 500 });
  }
  if (!latest.data) {
    return Response.json({ error: true, message: 'You cannot create a follow-up for this customer.' }, { status: 403 });
  }
  if (latest.data.branch_id && latest.data.branch_id !== branchId) {
    const branch = latest.data.branch_name ?? 'the customer’s latest branch';
    return Response.json({ error: true, message: `Assign this follow-up at ${branch}. Refresh the customer profile if the branch changed.` }, { status: 422 });
  }
  const { error } = await context.supabase.from('crm_follow_ups').insert({
    customer_id: customerId, branch_id: branchId, assignee_id: assigneeId, due_on: dueOn, next_action: nextAction,
  });
  if (error?.code === '42501') {
    return Response.json({ error: true, message: 'The selected staff member must be eligible for this branch. Refresh the profile if the customer’s latest branch changed.' }, { status: 403 });
  }
  if (error) return Response.json({ error: true, message: toUserFriendlyError(error, 'Could not create the follow-up.') }, { status: 400 });
  revalidatePath('/admin/crm/follow-ups');
  revalidatePath('/admin/crm/' + customerId);
  return Response.json({ error: false, message: 'Follow-up created.' }, { status: 201 });
}
