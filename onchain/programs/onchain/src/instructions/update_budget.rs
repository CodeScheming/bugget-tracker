use anchor_lang::prelude::*;

use crate::{constants::*, error::BudgetError, state::Budget};

#[derive(Accounts)]
pub struct UpdateBudget<'info> {
    #[account(mut, has_one = authority)]
    pub budget: Account<'info, Budget>,
    pub authority: Signer<'info>,
}

pub fn handler(
    ctx: Context<UpdateBudget>,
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
    budget.name = name;
    budget.currency = currency;
    budget.limit = limit;
    budget.period = period;
    budget.updated_at = now;

    Ok(())
}
