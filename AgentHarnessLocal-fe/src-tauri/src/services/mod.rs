pub mod files;
pub mod terminal;
pub(crate) mod ssh_folders;

#[cfg(target_os="linux")]
pub mod ui_rendering;
pub mod colab_mcp;

pub mod models;

pub mod code_sandbox;
mod code_mode;
mod code_snapshot;

pub mod permissions;
pub mod agent_types;
pub mod agent;

pub mod agent_tools;

mod task_intent;
mod tool_catalog;
mod history_memory;
mod web_research;
