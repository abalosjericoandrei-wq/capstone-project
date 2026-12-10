import { LoginPageContent } from '@/components/auth/LoginPageContent';

export const metadata = {
  title: 'Customer Login',
  description: 'Sign in to your customer account',
};

export default function LoginPage() {
  return <LoginPageContent portal="customer" />;
}
