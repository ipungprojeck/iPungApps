import { useMoney } from '@/hooks/useMoney';
import { useAuthStore } from '@/store/authStore';
import type { PreparedTransaction } from '@/lib/data-portability';
import { importPreparedTransactions } from '@/lib/transaction-service';
import DataPortabilityPage from './DataPortabilityPage';

export default function DataPageRoute({ embedded = false }: { embedded?: boolean }) {
  const user = useAuthStore((state) => state.user);
  const { baseCurrency, rates } = useMoney();
  if (!user) return null;

  const importRecords = async (records: PreparedTransaction[]) => {
    await importPreparedTransactions(user.id, records, { baseCurrency, rates });
  };

  return <DataPortabilityPage onImport={importRecords} embedded={embedded} />;
}
