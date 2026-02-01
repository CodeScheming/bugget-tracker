use anchor_lang::prelude::*;

use crate::state::Budget;

#[derive(Accounts)]
pub struct CloseBudget<'info> {
    #[account(mut, has_one = authority, close = authority)]
    pub budget: Account<'info, Budget>,
    pub authority: Signer<'info>,
}

pub fn handler(_ctx: Context<CloseBudget>) -> Result<()> {
    Ok(())
}
