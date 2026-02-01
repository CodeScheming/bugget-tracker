use anchor_lang::prelude::*;

use crate::{constants::*, error::BudgetError, state::Budget};

#[derive(Accounts)]
pub struct CreateBudget<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(init, payer = authority, space = Budget::LEN)]
    pub budget: Account<'info, Budget>,
    pub system_program: Program<'info, System>,
}

pub fn handler(
    ctx: Context<CreateBudget>,
    name: String,
    currency: String,
    limit: i64,
    period: u8,
) -> Result<()> {
    if name.len() > MAX_BUDGET_NAME_LEN {
        return err!(BudgetError::NameTooLong);
    }
    if currency.len() > MAX_CURRENCY_LEN {
        return err!(BudgetError::CurrencyTooLong);
    }
    if limit < 0 {
        return err!(BudgetError::InvalidLimit);
    }

    let now = Clock::get()?.unix_timestamp;
    let budget = &mut ctx.accounts.budget;
    budget.authority = ctx.accounts.authority.key();
    budget.name = name;
    budget.currency = currency;
    budget.limit = limit;
    budget.period = period;
    budget.created_at = now;
    budget.updated_at = now;
    budget.transaction_count = 0;

    Ok(())
}
