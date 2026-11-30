import { z } from 'zod';

export const cancellationReasonError = 'Enter a cancellation reason between 3 and 1500 characters.';
export const cancellationReasonSchema = z.string().trim().min(3).max(1500);
