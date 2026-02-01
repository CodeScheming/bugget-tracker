use anchor_lang::prelude::*;

use crate::constants::*;

#[account]
pub struct Budget {
    pub authority: Pubkey,
    pub name: String,
    pub currency: String,
    pub limit: i64,
    pub period: u8,
    pub created_at: i64,
    pub updated_at: i64,
    pub transaction_count: u64,
}

impl Budget {
    pub const LEN: usize = 8
        + 32
        + 4 + MAX_BUDGET_NAME_LEN
        + 4 + MAX_CURRENCY_LEN
        + 8
        + 1
        + 8
        + 8
        + 8;
}

#[account]
pub struct Transaction {
    pub authority: Pubkey,
    pub budget: Pubkey,
    pub amount: i64,
    pub category: String,
    pub note: String,
    pub occurred_at: i64,
    pub recurring: bool,
}

impl Transaction {
    pub const LEN: usize = 8
        + 32
        + 32
        + 8
        + 4 + MAX_CATEGORY_LEN
        + 4 + MAX_NOTE_LEN
        + 8
        + 1;
}
