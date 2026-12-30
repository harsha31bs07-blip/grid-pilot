//! The engine of Hand on the Switch.
pub mod flow;
pub mod free;
pub mod json;
pub mod july;
pub mod least;
pub mod storm;
pub mod today;
#[cfg(target_arch = "wasm32")]
pub mod web;
