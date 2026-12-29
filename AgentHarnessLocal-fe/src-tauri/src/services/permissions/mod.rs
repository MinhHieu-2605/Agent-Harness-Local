// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Nền quyền Rust độc lập model/executor; vé trong RAM, chỉ dùng một lần ===
mod policy;
mod scope;
#[cfg(test)]
mod tests;
mod types;
use crate::{
    config::{AGENT_PERMISSION_OWNER_BYTES, AGENT_PERMISSION_TICKETS},
    storage::Store,
};
use scope::{Scope, Stamp};
pub(crate) use policy::{policy_rows, ssh_command_decision, PolicyRow};
pub(crate) use scope::DirectoryTarget;
use std::{collections::HashMap, sync::Mutex};
pub use types::{Action, ApprovalMode, Decision, ExecutionBoundary, Permit, Preview};
struct Ticket {
    owner: String,
    scope: Scope,
    action: Action,
    stamps: Vec<Stamp>,
    approved: bool,
}
#[derive(Clone, PartialEq, Eq)]
pub(crate) struct AgentPolicyKey {
    pub mode: ApprovalMode,
    pub project_id: Option<String>,
    identity: String,
}
impl AgentPolicyKey {
    pub(crate) fn same_project(&self, current: &Self) -> bool {
        self.project_id.is_some() && self.project_id == current.project_id && self.identity == current.identity
    }
}
#[derive(Default)]
pub struct PermissionGate {
    tickets: Mutex<HashMap<String, Ticket>>,
}
impl PermissionGate {
    pub(crate) fn existing_directory_target(&self, store: &Store, session: &str, path: &str) -> Result<Option<DirectoryTarget>, String> {
        Ok(Scope::load(store, session)?.existing_directory_target(path))
    }

    pub(crate) fn first_missing_directory_parent(&self, store: &Store, session: &str, path: &str) -> Result<Option<String>, String> {
        Ok(Scope::load(store, session)?.first_missing_directory_parent(path))
    }

    /// Read-only preparation metadata; this never issues an execution capability.
    pub(crate) fn context(&self,store:&Store,session_id:&str)->Result<(Option<std::path::PathBuf>,Vec<std::path::PathBuf>),String> {
        let scope=Scope::load(store,session_id)?;Ok((scope.root,scope.private))
    }
    pub(crate) fn policy_key(&self, store: &Store, session_id: &str) -> Result<AgentPolicyKey, String> {
        let scope = Scope::load(store, session_id)?;
        let identity = serde_json::to_string(&(scope.project_generation, scope.root, scope.private))
            .map_err(|error| error.to_string())?;
        Ok(AgentPolicyKey { mode: scope.mode, project_id: scope.project_id, identity })
    }

    pub fn prepare(
        &self,
        store: &Store,
        owner: &str,
        session_id: &str,
        action: Action,
    ) -> Result<Preview, String> {
        if owner.is_empty() || owner.len() > AGENT_PERMISSION_OWNER_BYTES {
            return Err("Invalid permission owner".into());
        }
        let scope = Scope::load(store, session_id)?;
        let (decision, reason, stamps) = policy::evaluate(&scope, &action);
        let request_id = if decision == Decision::Deny {
            None
        } else {
            let mut tickets = self.tickets.lock().map_err(|_| "Permission gate is busy")?;
            if tickets.len() >= AGENT_PERMISSION_TICKETS {
                return Err("Too many pending permission requests".into());
            }
            let id = uuid::Uuid::new_v4().to_string();
            tickets.insert(
                id.clone(),
                Ticket {
                    owner: owner.into(),
                    scope,
                    action: action.clone(),
                    stamps,
                    approved: decision == Decision::Allow,
                },
            );
            Some(id)
        };
        Ok(Preview {
            decision,
            reason: reason.into(),
            request_id,
            action,
        })
    }
    // Only trusted UI commands may call resolve. No model/tool-supplied bool reaches this method.
    pub fn resolve(&self, store: &Store, owner: &str, id: &str, allow: bool) -> Result<(), String> {
        let mut tickets = self.tickets.lock().map_err(|_| "Permission gate is busy")?;
        let ticket = tickets.get(id).ok_or("Permission request is unavailable")?;
        if ticket.owner != owner {
            return Err("Permission owner mismatch".into());
        }
        if !allow {
            tickets.remove(id);
            return Ok(());
        }
        if ticket.approved {
            return Err("Permission request was already approved".into());
        }
        if let Err(error) = Self::validate(store, ticket) {
            tickets.remove(id);
            return Err(error);
        }
        tickets.get_mut(id).unwrap().approved = true;
        Ok(())
    }
    pub fn consume(&self, store: &Store, owner: &str, id: &str) -> Result<Permit, String> {
        let ticket = {
            let mut tickets = self.tickets.lock().map_err(|_| "Permission gate is busy")?;
            let ticket = tickets.get(id).ok_or("Permission request is unavailable")?;
            if ticket.owner != owner {
                return Err("Permission owner mismatch".into());
            }
            if !ticket.approved {
                return Err("Permission requires explicit approval".into());
            }
            tickets.remove(id).unwrap()
        };
        Self::validate(store, &ticket)?;
        Ok(Permit {
            action: ticket.action,
            session_id: ticket.scope.session_id,
            root: ticket.scope.root,
            protected_roots: ticket.scope.private,
        })
    }
    fn validate(store: &Store, ticket: &Ticket) -> Result<(), String> {
        let current = Scope::load(store, &ticket.scope.session_id)?;
        let (decision, _, stamps) = policy::evaluate(&current, &ticket.action);
        if current != ticket.scope || decision == Decision::Deny || stamps != ticket.stamps {
            return Err("Permission scope changed; request approval again".into());
        }
        Ok(())
    }
    pub fn invalidate_owner(&self, owner: &str) {
        if let Ok(mut tickets) = self.tickets.lock() {
            tickets.retain(|_, ticket| ticket.owner != owner);
        }
    }
    pub fn invalidate_session(&self, id: &str) {
        if let Ok(mut tickets) = self.tickets.lock() {
            tickets.retain(|_, ticket| ticket.scope.session_id != id);
        }
    }
    #[cfg(test)]
    fn pending_count(&self) -> usize {
        self.tickets.lock().unwrap().len()
    }
}
