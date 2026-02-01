pub mod constants;
pub mod error;
pub mod instructions;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("9NiEMANqStedgsbupBT9Dpzgv8QiD89EXkPrWiJjTi53");

#[program]
pub mod onchain {
    use super::*;

    pub fn create_budget(
        ctx: Context<CreateBudget>,
        name: String,
        currency: String,
        limit: i64,
        period: u8,
    ) -> Result<()> {
        create_budget::handler(ctx, name, currency, limit, period)
    }

    pub fn update_budget(
        ctx: Context<UpdateBudget>,
        name: String,
        currency: String,
        limit: i64,
        period: u8,
    ) -> Result<()> {
        update_budget::handler(ctx, name, currency, limit, period)
    }

    pub fn add_transaction(
        ctx: Context<AddTransaction>,
        amount: i64,
        category: String,
        note: String,
        occurred_at: i64,
        recurring: bool,
    ) -> Result<()> {
        add_transaction::handler(ctx, amount, category, note, occurred_at, recurring)
    }

    pub fn close_budget(ctx: Context<CloseBudget>) -> Result<()> {
        close_budget::handler(ctx)
    }
}
