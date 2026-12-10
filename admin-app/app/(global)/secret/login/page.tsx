import { LoginPageContent } from '@/components/auth/LoginPageContent';

export const metadata = {
  title: 'Admin & Staff Portal',
  description: 'Sign in to the staff portal',
  robots: { index: false, follow: false },
};

export default function StaffLoginPage() {
  return <LoginPageContent portal="staff" />;
}
