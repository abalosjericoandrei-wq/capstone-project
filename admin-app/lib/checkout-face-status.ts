export type FaceMatchStatus = 'face_verified' | 'manual_review';

export function checkoutFaceStatus(score: number | null): FaceMatchStatus {
  return score !== null && score >= 85 ? 'face_verified' : 'manual_review';
}
