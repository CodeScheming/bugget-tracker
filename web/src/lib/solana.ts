import { AnchorProvider, Program } from "@coral-xyz/anchor";
import { Connection, Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import type { WalletContextState } from "@solana/wallet-adapter-react";

import idl from "../idl/onchain.json";
import type { Budget, Transaction } from "../types";

const programId = new PublicKey(idl.metadata.address);

function getProvider(connection: Connection, wallet: WalletContextState) {
  return new AnchorProvider(connection, wallet as never, {
    commitment: "confirmed",
  });
}

export function getProgram(connection: Connection, wallet: WalletContextState) {
  const provider = getProvider(connection, wallet);
  return new Program(idl as never, programId, provider);
}

export async function createBudgetOnchain({
  connection,
  wallet,
  budget,
}: {
  connection: Connection;
  wallet: WalletContextState;
  budget: Budget;
}) {
  if (!wallet.publicKey) return;
  const program = getProgram(connection, wallet);
  const budgetKeypair = Keypair.generate();

  await program.methods
    .createBudget(budget.name, budget.currency, BigInt(Math.round(budget.limit)), periodToNumber(budget.period))
    .accounts({
      authority: wallet.publicKey,
      budget: budgetKeypair.publicKey,
      systemProgram: SystemProgram.programId,
    })
    .signers([budgetKeypair])
    .rpc();

  return budgetKeypair.publicKey.toBase58();
}

export async function addTransactionOnchain({
  connection,
  wallet,
  transaction,
}: {
  connection: Connection;
  wallet: WalletContextState;
  transaction: Transaction;
}) {
  if (!wallet.publicKey) return;
  let budgetKey: PublicKey;
  try {
    budgetKey = new PublicKey(transaction.budgetId);
  } catch {
    return;
  }
  const program = getProgram(connection, wallet);
  const transactionKeypair = Keypair.generate();

  await program.methods
    .addTransaction(
      BigInt(Math.round(transaction.amount)),
      transaction.category,
      transaction.note,
      BigInt(new Date(transaction.occurredAt).getTime() / 1000),
      transaction.recurring
    )
    .accounts({
      budget: budgetKey,
      authority: wallet.publicKey,
      transaction: transactionKeypair.publicKey,
      systemProgram: SystemProgram.programId,
    })
    .signers([transactionKeypair])
    .rpc();

  return transactionKeypair.publicKey.toBase58();
}

function periodToNumber(period: Budget["period"]) {
  switch (period) {
    case "weekly":
      return 0;
    case "monthly":
      return 1;
    case "quarterly":
      return 2;
    case "yearly":
      return 3;
    default:
      return 1;
  }
}
