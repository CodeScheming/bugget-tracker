use anchor_lang::prelude::*;

#[error_code]
pub enum BudgetError {
    #[msg("Budget name is too long.")]
    NameTooLong,
    #[msg("Currency code is too long.")]
    CurrencyTooLong,
    #[msg("Category is too long.")]
    CategoryTooLong,
    #[msg("Note is too long.")]
    NoteTooLong,
    #[msg("Budget limit must be zero or positive.")]
    InvalidLimit,
}
