//! The engine of Hand on the Switch.
pub mod flow;
pub mod json;
pub mod july;
pub mod storm;
pub mod today;
pub mod least;
#[cfg(target_arch = "wasm32")]
pub mod web;
