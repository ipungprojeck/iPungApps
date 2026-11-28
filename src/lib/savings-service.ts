import { db } from '@/db';
import { calculateSavingsGoalCurrentMinor } from '@/lib/balances';
import { FinanceError } from '@/lib/finance-errors';
import type {
  CurrencyCode,
  SavingsGoal,
  SavingsGoalContribution,
  SavingsGoalStatus,
} from '@/types';

export interface SavingsGoalInput {
  walletId?: string | undefined;
  name: string;
  targetAmountMinor: number;
  currency: CurrencyCode;
  targetDate?: string | undefined;
  color: string;
  icon?: string | undefined;
}

export interface ContributionInput {
  amountMinor: number;
  contributedAt: string;
  note?: string | undefined;
}

function now(): string {
  return new Date().toISOString();
}

async function validateWallet(userId: string, walletId: string | undefined): Promise<void> {
  if (!walletId) return;
  const wallet = await db.wallets.get(walletId);
  if (!wallet || wallet.userId !== userId || wallet.deletedAt) {
    throw new FinanceError('WALLET_NOT_FOUND');
  }
}

export async function createSavingsGoal(
  userId: string,
  input: SavingsGoalInput,
): Promise<SavingsGoal> {
  if (!Number.isSafeInteger(input.targetAmountMinor) || input.targetAmountMinor <= 0) {
    throw new FinanceError('INVALID_AMOUNT');
  }
  await validateWallet(userId, input.walletId);
  const timestamp = now();
  const goal: SavingsGoal = {
    id: crypto.randomUUID(),
    userId,
    ...input,
    currentAmountMinor: 0,
    status: 'active',
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await db.savingsGoals.add(goal);
  return goal;
}

export async function updateSavingsGoal(
  userId: string,
  goalId: string,
  input: SavingsGoalInput,
): Promise<SavingsGoal> {
  return db.transaction(
    'rw',
    db.savingsGoals,
    db.savingsGoalContributions,
    db.wallets,
    async () => {
      const goal = await db.savingsGoals.get(goalId);
      if (!goal || goal.userId !== userId || goal.deletedAt)
        throw new FinanceError('GOAL_NOT_FOUND');
      if (!Number.isSafeInteger(input.targetAmountMinor) || input.targetAmountMinor <= 0) {
        throw new FinanceError('INVALID_AMOUNT');
      }
      await validateWallet(userId, input.walletId);
      const contributionCount = await db.savingsGoalContributions
        .where('goalId')
        .equals(goalId)
        .count();
      if (contributionCount > 0 && goal.currency !== input.currency) {
        throw new FinanceError('GOAL_CURRENCY_LOCKED');
      }
      const updated: SavingsGoal = { ...goal, ...input, updatedAt: now() };
      await db.savingsGoals.put(updated);
      return updated;
    },
  );
}

export async function setSavingsGoalStatus(
  userId: string,
  goalId: string,
  status: SavingsGoalStatus,
): Promise<void> {
  const goal = await db.savingsGoals.get(goalId);
  if (!goal || goal.userId !== userId || goal.deletedAt) throw new FinanceError('GOAL_NOT_FOUND');
  const timestamp = now();
  const updated: SavingsGoal = {
    ...goal,
    status,
    ...(status === 'completed' ? { completedAt: timestamp } : {}),
    updatedAt: timestamp,
  };
  if (status !== 'completed') delete updated.completedAt;
  await db.savingsGoals.put(updated);
}

export async function addGoalContribution(
  userId: string,
  goalId: string,
  input: ContributionInput,
): Promise<SavingsGoalContribution> {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new FinanceError('INVALID_AMOUNT');
  }
  return db.transaction('rw', db.savingsGoals, db.savingsGoalContributions, async () => {
    const goal = await db.savingsGoals.get(goalId);
    if (!goal || goal.userId !== userId || goal.deletedAt) throw new FinanceError('GOAL_NOT_FOUND');
    const timestamp = now();
    const existing = await db.savingsGoalContributions.where('goalId').equals(goalId).toArray();
    if (existing.length === 0 && goal.currentAmountMinor > 0) {
      await db.savingsGoalContributions.add({
        id: crypto.randomUUID(),
        userId,
        goalId,
        amountMinor: goal.currentAmountMinor,
        currency: goal.currency,
        contributedAt: goal.createdAt,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    }
    const contribution: SavingsGoalContribution = {
      id: crypto.randomUUID(),
      userId,
      goalId,
      amountMinor: input.amountMinor,
      currency: goal.currency,
      contributedAt: input.contributedAt,
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    await db.savingsGoalContributions.add(contribution);
    const contributions = await db.savingsGoalContributions
      .where('goalId')
      .equals(goalId)
      .toArray();
    const currentAmountMinor = calculateSavingsGoalCurrentMinor(goal, contributions);
    const updatedGoal: SavingsGoal = {
      ...goal,
      currentAmountMinor,
      status: currentAmountMinor >= goal.targetAmountMinor ? 'completed' : 'active',
      updatedAt: timestamp,
    };
    if (currentAmountMinor >= goal.targetAmountMinor) updatedGoal.completedAt = timestamp;
    else delete updatedGoal.completedAt;
    await db.savingsGoals.put(updatedGoal);
    return contribution;
  });
}

export async function deleteGoalContribution(
  userId: string,
  contributionId: string,
): Promise<void> {
  return db.transaction('rw', db.savingsGoals, db.savingsGoalContributions, async () => {
    const contribution = await db.savingsGoalContributions.get(contributionId);
    if (!contribution || contribution.userId !== userId) throw new FinanceError('GOAL_NOT_FOUND');
    const goal = await db.savingsGoals.get(contribution.goalId);
    if (!goal || goal.userId !== userId) throw new FinanceError('GOAL_NOT_FOUND');
    const timestamp = now();
    await db.savingsGoalContributions.update(contributionId, {
      deletedAt: timestamp,
      updatedAt: timestamp,
    });
    const contributions = await db.savingsGoalContributions
      .where('goalId')
      .equals(goal.id)
      .toArray();
    const currentAmountMinor = calculateSavingsGoalCurrentMinor(goal, contributions);
    const updatedGoal: SavingsGoal = {
      ...goal,
      currentAmountMinor,
      status: currentAmountMinor >= goal.targetAmountMinor ? 'completed' : 'active',
      updatedAt: timestamp,
    };
    if (currentAmountMinor >= goal.targetAmountMinor) updatedGoal.completedAt = timestamp;
    else delete updatedGoal.completedAt;
    await db.savingsGoals.put(updatedGoal);
  });
}
