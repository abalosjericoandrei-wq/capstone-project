'use client';

import { useVerifiedAdminProfile } from '@/components/providers/AdminProvider';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import type { StaffChatSelection } from '@/components/support-chat/StaffChatInbox';
import { StaffChatInbox } from '@/components/support-chat/StaffChatInbox';

export function AdminChatsView({ initialThread }: { initialThread?: StaffChatSelection | null }) {
  const profile = useVerifiedAdminProfile();
  if (!profile || !(hasPermission(profile, PERMISSIONS.supportChatManage))) return null;
  return <StaffChatInbox userId={profile.id} initialThread={initialThread} />;
}
