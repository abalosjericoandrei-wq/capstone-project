'use server';

import { z } from 'zod';
import type { ActionResult } from '@/data/actions/auth';
import { getAdminSystemSettings } from '@/data/commerce/system-settings';
import type { AdminSystemSettings } from '@/data/commerce/system-settings';

export async function getAdminSystemSettingsAction(category: "business"|"checkout"|"payments"|"policies" = "business"): Promise<
  ActionResult<AdminSystemSettings>
> {
  const result = await getAdminSystemSettings(z.enum(['business','checkout','payments','policies']).parse(category));
  if (!result.data) {
    return {
      success: false,
      error: result.error ?? 'System settings could not be loaded.',
    };
  }

  return { success: true, data: result.data };
}
