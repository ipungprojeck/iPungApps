import AppRouter from './router';
import { WelcomeSplash } from '@/features/auth/WelcomeSplash';
import { useAuthStore } from '@/store/authStore';

export default function App() {
  const authenticated = useAuthStore((state) => state.status === 'authenticated');

  return (
    <>
      {authenticated && <WelcomeSplash />}
      <AppRouter />
    </>
  );
}
