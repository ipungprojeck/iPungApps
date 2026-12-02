import type {
  CashflowTransactionType,
  EditableTransactionType,
  SavingsGoal,
  SavingsGoalContribution,
  Transaction,
  Wallet,
} from '@/types';

export function isPostedTransaction(transaction: Transaction): boolean {
  return transaction.status === 'cleared' && transaction.deletedAt == null;
}

/** Cash-flow entries exclude transfers and debt ledger movements (principal, borrowing, lending). */
export function isCashflowTransaction(
  transaction: Transaction,
): transaction is Transaction & { type: CashflowTransactionType } {
  return transaction.type === 'income' || transaction.type === 'expense';
}

export function isEditableTransaction(
  transaction: Transaction,
): transaction is Transaction & { type: EditableTransactionType } {
  return (
    transaction.type === 'income' ||
    transaction.type === 'expense' ||
    transaction.type === 'transfer'
  );
}

export function getTransactionWalletImpactMinor(transaction: Transaction): number {
  if (!isPostedTransaction(transaction)) return 0;
  const amount = transaction.walletAmountMinor ?? transaction.amountMinor;
  if (transaction.type === 'income' || transaction.type === 'debt_in') return amount;
  if (
    transaction.type === 'expense' ||
    transaction.type === 'debt_out' ||
    transaction.type === 'inventory_purchase'
  )
    return -amount;
  return transaction.transferLeg === 'destination' ? amount : -amount;
}

export function calculateWalletBalanceMinor(
  wallet: Wallet,
  transactions: readonly Transaction[],
): number {
  return transactions.reduce(
    (balance, transaction) =>
      transaction.walletId === wallet.id
        ? balance + getTransactionWalletImpactMinor(transaction)
        : balance,
    wallet.openingBalanceMinor,
  );
}

export function calculateWalletBalances(
  wallets: readonly Wallet[],
  transactions: readonly Transaction[],
): Map<string, number> {
  const balances = new Map(wallets.map((wallet) => [wallet.id, wallet.openingBalanceMinor]));
  for (const transaction of transactions) {
    const balance = balances.get(transaction.walletId);
    if (balance !== undefined) {
      balances.set(transaction.walletId, balance + getTransactionWalletImpactMinor(transaction));
    }
  }
  return balances;
}

export function calculateSavingsGoalCurrentMinor(
  goal: SavingsGoal,
  contributions: readonly SavingsGoalContribution[],
): number {
  if (contributions.length === 0 && goal.currentAmountMinor !== 0) return goal.currentAmountMinor;
  return contributions.reduce(
    (total, contribution) =>
      contribution.deletedAt == null ? total + contribution.amountMinor : total,
    0,
  );
}
