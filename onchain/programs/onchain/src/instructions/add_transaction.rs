use anchor_lang::prelude::*;

use crate::{constants::*, error::BudgetError, state::{Budget, Transaction}};

#[derive(Accounts)]
pub struct AddTransaction<'info> {
    #[account(mut, has_one = authority)]
    pub budget: Account<'info, Budget>,
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(init, payer = authority, space = Transaction::LEN)]
    pub transaction: Account<'info, Transaction>,
    pub system_program: Program<'info, System>,
}

pub fn handler(
    ctx: Context<AddTransaction>,
    amount: i64,
    category: String,
    note: String,
    occurred_at: i64,
    recurring: bool,
) -> Result<()> {
    if category.len() > MAX_CATEGORY_LEN {
        return err!(BudgetError::CategoryTooLong);
    }
    if note.len() > MAX_NOTE_LEN {
        return err!(BudgetError::NoteTooLong);
    }

    let transaction = &mut ctx.accounts.transaction;
    transaction.authority = ctx.accounts.authority.key();
    transaction.budget = ctx.accounts.budget.key();
    transaction.amount = amount;
    transaction.category = category;
    transaction.note = note;
    transaction.occurred_at = occurred_at;
    transaction.recurring = recurring;

    let now = Clock::get()?.unix_timestamp;
    let budget = &mut ctx.accounts.budget;
    budget.transaction_count = budget.transaction_count.saturating_add(1);
    budget.updated_at = now;

    Ok(())
}
